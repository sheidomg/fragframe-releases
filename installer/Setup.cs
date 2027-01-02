using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Net;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("FragFrame Setup")]
[assembly: AssemblyProduct("FragFrame")]
[assembly: AssemblyVersion(Build.Version)]

// Язык установщика: выбранный в программе, а при первой установке — по языку Windows
static class L {
    static readonly bool Russian=Detect();
    public static string T(string ru,string en){return Russian?ru:en;}
    static bool Detect(){
        try{
            string file=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FragFrameStudio","profile-repair","settings.json");
            if(File.Exists(file))return !System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(file),"\"language\"\\s*:\\s*\"en\"");
        }catch(Exception){}
        return Array.IndexOf(new[]{"ru","uk","be","kk"},System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName)>=0;
    }
}

// Тот же AppUserModelID, что у окна программы: Windows связывает окно с ярлыком и берёт его имя и значок
static class Shell {
    [StructLayout(LayoutKind.Sequential,Pack=4)] struct Key {public Guid Id;public uint Pid;}
    [StructLayout(LayoutKind.Sequential)] struct Value {public ushort Type,A,B,C;public IntPtr Data,More;}
    [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IStore {
        void GetCount(out uint count);void GetAt(uint index,out Key key);
        void GetValue(ref Key key,out Value value);void SetValue(ref Key key,ref Value value);void Commit();
    }
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,PreserveSig=false)]
    static extern void SHGetPropertyStoreFromParsingName(string path,IntPtr bind,int flags,ref Guid id,out IStore store);
    [DllImport("shell32.dll")] static extern void SHChangeNotify(int id,uint flags,IntPtr a,IntPtr b);
    public static void Identify(string link,string appId) {
        var iid=typeof(IStore).GUID;IStore store;
        SHGetPropertyStoreFromParsingName(link,IntPtr.Zero,2,ref iid,out store);
        var key=new Key{Id=new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),Pid=5};
        var value=new Value{Type=31,Data=Marshal.StringToCoTaskMemUni(appId)};
        try{store.SetValue(ref key,ref value);store.Commit();}
        finally{Marshal.FreeCoTaskMem(value.Data);Marshal.ReleaseComObject(store);}
        var path=Marshal.StringToHGlobalUni(link);
        try{SHChangeNotify(0x2000,5,path,IntPtr.Zero);}finally{Marshal.FreeHGlobal(path);}
    }
}

public static class Package {
    public const string FFUrl="https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-full_build-shared.zip";
    public const string FFHash="d010a19b78d5eae62dca8d4c7f195acd56dae8ed6fb85f72821edd9437da2898";
    const string FFDir=@"tools\ffmpeg-master-latest-win64-gpl-shared";
    public const string Product="FragFrame";
    static void Check(Stream file,string expected) {
        using(var sha=SHA256.Create()){
            var actual=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
            if(actual!=expected)throw new InvalidDataException(L.T("Проверка SHA-256 не пройдена. Повторите загрузку.","The SHA-256 check failed. Download it again."));
            file.Position=0;
        }
    }
    static void Extract(Stream zip,string dest,bool ff,Action<int,string> report) {
        string prefix=Path.GetFullPath(dest)+Path.DirectorySeparatorChar;
        using(var data=new ZipArchive(zip,ZipArchiveMode.Read,true)){
            long total=0,done=0;
            foreach(var e in data.Entries)total+=e.Length;
            int pct=-1;
            byte[] buf=new byte[131072];
            foreach(var entry in data.Entries) {
                string rel=entry.FullName.Replace('\\','/');
                if(ff) {
                    if(!rel.StartsWith("ffmpeg-9.1-full_build-shared/",StringComparison.Ordinal))throw new InvalidDataException(L.T("Неожиданный формат FFmpeg.","Unexpected FFmpeg format."));
                    rel=rel.Substring(rel.IndexOf('/')+1);
                }
                if(rel==""||rel.EndsWith("/"))continue;
                string file=Path.GetFullPath(Path.Combine(dest,rel));
                if(rel.Contains(":")||!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException(L.T("Путь за пределами установки.","The path is outside the installation."));
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using(var input=entry.Open())
                using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write)){
                    int count;
                    while((count=input.Read(buf,0,buf.Length))>0) {
                        output.Write(buf,0,count); done+=count;
                        int current=(ff?85:46)+(int)(done*(ff?14:38)/total);
                        if(current!=pct){pct=current; report(pct,ff?L.T("Установка FFmpeg и FFprobe","Installing FFmpeg and FFprobe"):L.T("Установка редактора и компонентов","Installing the editor and components"));}
                    }
                    if(output.Length!=entry.Length)throw new InvalidDataException(L.T("Неполный файл ","Incomplete file ")+entry.Name);
                }
            }
        }
    }
    static void Download(string file,Action<int,string> report) {
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        var req=(HttpWebRequest)WebRequest.Create(FFUrl);
        req.UserAgent="FragFrame-Studio/"+Build.Version;
        req.Timeout=45000;req.ReadWriteTimeout=45000;
        using(var response=req.GetResponse())
        using(var input=response.GetResponseStream())
        using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write)) {
            if(response.ResponseUri.Scheme!="https")throw new InvalidDataException(L.T("Небезопасный адрес архива.","Unsafe archive address."));
            byte[] buf=new byte[131072]; int count,prev=-1;
            while((count=input.Read(buf,0,buf.Length))>0){
                output.Write(buf,0,count);
                if(output.Length>104990867)throw new InvalidDataException(L.T("Неверный размер архива FFmpeg.","Wrong FFmpeg archive size."));
                int pct=3+(int)(output.Length*40/104990867);
                if(pct!=prev){prev=pct;report(pct,L.T("Загрузка FFmpeg 9.1     ","Downloading FFmpeg 9.1     ")+output.Length/1048576+L.T(" / 100 МБ"," / 100 MB"));}
            }
        }
    }
    // Ярлык всегда указывает на только что установленную версию: повторная установка его перезаписывает.
    public static string Link(string folder,string exe) {
        Directory.CreateDirectory(folder);
        string file=Path.Combine(folder,Product+".lnk"),dir=Path.GetDirectoryName(exe);
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=shell.CreateShortcut(file);
        link.TargetPath=exe;link.WorkingDirectory=dir;link.IconLocation=Path.Combine(dir,"FragFrame.ico")+",0";
        link.Description="FragFrame "+Build.Version;link.Save();
        // Без значка и с ним ярлык работает одинаково, поэтому ошибка здесь не мешает установке
        try{Shell.Identify(file,"FragFrame.Desktop");}catch(Exception){}
        return file;
    }
    public static string Install(string root,string localArchive,Action<int,string> report) {
        if(report==null)report=(p,s)=>{};
        Directory.CreateDirectory(root);
        if(new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace<1400000000L)throw new IOException(L.T("Освободите 1,4 ГБ на диске.","Free up 1.4 GB of disk space."));
        string id=Guid.NewGuid().ToString("N");
        string dest=Path.Combine(root,Build.Version+"-"+id.Substring(0,10));
        string stage=Path.Combine(root,".setup-"+id);
        Directory.CreateDirectory(stage);
        try {
            report(1,L.T("Проверка пакета","Checking the package"));
            using(var app=typeof(Package).Assembly.GetManifestResourceStream("Studio.zip")){
                Check(app,Build.Hash);
                bool remote=!File.Exists(localArchive);
                if(remote){
                    report(3,L.T("Соединение с GitHub","Connecting to GitHub"));
                    localArchive=Path.Combine(stage,"ffmpeg.zip");
                    Download(localArchive,report);
                }
                using(var ff=File.OpenRead(localArchive)){
                    report(44,L.T("Проверка SHA-256","Checking SHA-256"));
                    Check(ff,FFHash);
                    Extract(app,stage,false,report);
                    Extract(ff,Path.Combine(stage,FFDir),true,report);
                }
                if(remote)File.Delete(localArchive);
            }
            foreach(string item in new[]{Product+".exe",@"resources\app\main.cjs",@"tools\hlae\HLAE.exe",
                @"resources\mirv-pov\AfxHookSource2.dll",@"resources\reshade\ReShade64.dll",@"resources\demotools2\DemoTools2.dll",
                FFDir+@"\bin\ffmpeg.exe",FFDir+@"\bin\ffprobe.exe"})
                if(!File.Exists(Path.Combine(stage,item)))throw new InvalidDataException(L.T("Отсутствует ","Missing ")+item);
            // Register only this installation in the current Windows profile.
            string registry=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FragFrameStudio","installations");
            Directory.CreateDirectory(registry);
            File.WriteAllText(Path.Combine(stage,"resources","install.id"),id);
            string receipt=Path.Combine(registry,id);
            File.WriteAllText(receipt,Path.GetFullPath(dest));
            try { Directory.Move(stage,dest); }
            catch { File.Delete(receipt); throw; }
            report(100,L.T("Установка завершена","Installation complete"));
            return Path.Combine(dest,Product+".exe");
        } finally {
            if(Directory.Exists(stage))try{Directory.Delete(stage,true);}catch(IOException){}
        }
    }
}

public sealed class Setup : Form {
    static readonly Color Paper=Color.FromArgb(246,250,255), Ink=Color.FromArgb(24,33,49), Blue=Color.FromArgb(8,104,219), Muted=Color.FromArgb(70,87,111);
    readonly Button action=new Button();
    readonly CheckBox desktop=new CheckBox();
    readonly Label state=new Label(),percent=new Label();
    int progress;
    bool busy;
    string exe;
    // Запуск из программы кнопкой «Обновить»: ставится само и открывает новую версию.
    readonly bool update;
    Label Caption(string text,int x,int y,int w,int h,float size,Color color,bool bold=false,Label label=null){
        var item=label??new Label();
        item.SetBounds(x,y,w,h);item.Text=text;item.ForeColor=color;item.BackColor=Color.Transparent;
        item.Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel);
        item.TextAlign=ContentAlignment.MiddleLeft;Controls.Add(item);return item;
    }
    public Setup(bool update){
        this.update=update;
        Text=L.T("Установка FragFrame","FragFrame Setup");BackColor=Paper;ForeColor=Ink;DoubleBuffered=true;
        StartPosition=FormStartPosition.CenterScreen;ClientSize=new Size(658,430);
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Caption("FragFrame",91,26,310,32,16,Ink,true);
        Caption("WINDOWS   x64      /      "+Build.Version,403,26,220,32,12,Muted,true).TextAlign=ContentAlignment.MiddleRight;
        Caption(L.T("Установка FragFrame","FragFrame Setup"),34,101,500,51,35,Ink,true);
        Caption(L.T("Запись и монтаж хайлайтов CS2","Record and edit CS2 highlights"),36,154,490,28,17,Muted);
        Caption("HLAE    /    POV    /    ReShade    /    DemoTools2",36,198,590,26,15,Ink,true);
        Caption(L.T("FFmpeg и FFprobe загрузятся с GitHub  ·  100 МБ","FFmpeg and FFprobe are downloaded from GitHub  ·  100 MB"),36,226,600,26,14,Muted);
        Caption(L.T("Для текущего пользователя  ·  1,4 ГБ свободного места","For the current user  ·  1.4 GB of free space"),36,279,535,28,14,Muted,false,state);
        Caption("",570,279,53,28,14,Blue,true,percent).TextAlign=ContentAlignment.MiddleRight;
        desktop.SetBounds(38,358,350,40);desktop.Text=L.T("  Создать ярлык на рабочем столе","  Create a desktop shortcut");desktop.Checked=true;
        desktop.Font=new Font("Segoe UI",10);Controls.Add(desktop);
        action.SetBounds(438,355,184,46);action.FlatStyle=FlatStyle.Flat;action.FlatAppearance.BorderSize=0;
        action.BackColor=Blue;action.ForeColor=Color.White;action.Text=L.T("Установить  →","Install  →");action.Font=new Font("Segoe UI",11,FontStyle.Bold);
        using(var shape=new GraphicsPath()){
            shape.AddArc(0,0,46,46,90,180);shape.AddArc(138,0,46,46,270,180);
            shape.CloseFigure();action.Region=new Region(shape);
        }
        action.Cursor=Cursors.Hand;action.Click+=InstallClick;Controls.Add(action);AcceptButton=action;
        if(update){
            Text=L.T("Обновление FragFrame","FragFrame Update");desktop.Visible=false;
            desktop.Checked=File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Package.Product+".lnk"));
            Shown+=InstallClick;
        }
        FormClosing+=(s,e)=>{if(busy&&e.CloseReason==CloseReason.UserClosing)e.Cancel=true;};
    }
    protected override void OnPaint(PaintEventArgs e){
        base.OnPaint(e);var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var brush=new SolidBrush(Blue))using(var muted=new SolidBrush(Color.FromArgb(208,220,236)))
        {
            g.DrawIcon(Icon,new Rectangle(36,20,44,44));
            g.FillRectangle(muted,37,82,585,1);g.FillRectangle(muted,37,316,585,5);
            g.FillRectangle(brush,37,316,585*progress/100,5);
        }
    }
    void Progress(int p,string text){
        BeginInvoke((Action)(()=>{progress=p;state.Text=text;percent.Text=p+"%";Invalidate();}));
    }
    async void InstallClick(object sender,EventArgs args){
        if(busy)return;
        if(exe!=null){
            try{Process.Start(new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe)});Close();}
            catch(Exception e){MessageBox.Show(this,e.Message,Text);}return;
        }
        busy=true;desktop.Enabled=action.Enabled=false;action.Text=L.T("Установка…","Installing…");
        try{
            string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),Package.Product);
            string archive=Path.Combine(Application.StartupPath,"ffmpeg-9.1-full_build-shared.zip");
            exe=await Task.Run(()=>Package.Install(root,archive,Progress));
            // Список приложений меню «Пуск»: ярлык нужен всегда, даже без ярлыка на рабочем столе.
            try{Package.Link(Environment.GetFolderPath(Environment.SpecialFolder.Programs),exe);}
            catch(Exception){state.Text=L.T("FragFrame установлен. Добавить его в меню «Пуск» не удалось.","FragFrame is installed, but could not be added to the Start menu.");}
            if(desktop.Checked)try{
                Package.Link(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),exe);
                dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                string oldLink=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"FRAGFRAME Studio.lnk");
                if(File.Exists(oldLink)){
                    string oldTarget=shell.CreateShortcut(oldLink).TargetPath;
                    string legacy=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FRAGFRAME Studio");
                    if(!String.IsNullOrEmpty(oldTarget) && Path.GetFileName(oldTarget)=="FRAGFRAME Studio.exe" &&
                       Path.GetDirectoryName(Path.GetDirectoryName(oldTarget))==legacy && File.Exists(exe))
                        File.Delete(oldLink);
                }
            }catch(Exception){state.Text=L.T("FragFrame установлен. Создать ярлык не удалось.","FragFrame is installed, but the shortcut could not be created.");}
            desktop.Visible=false;action.Text=L.T("Открыть FragFrame","Open FragFrame");
            if(update){Process.Start(new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe)});busy=false;Close();}
        }catch(Exception e){
            state.Text=L.T("Не удалось установить компоненты","Could not install the components");action.Text=L.T("Повторить","Try again");
            MessageBox.Show(this,e.Message+Environment.NewLine+L.T("Если GitHub недоступен, положите проверенный архив ffmpeg-9.1-full_build-shared.zip рядом с установщиком.","If GitHub is unavailable, put the verified archive ffmpeg-9.1-full_build-shared.zip next to the installer."),Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);
        }finally{busy=false;action.Enabled=desktop.Enabled=true;}
    }
    [STAThread] public static void Main(string[] args){
        // Второй установщик, запущенный одновременно, сразу закрывается: вдвоём они писали бы одни и те же файлы
        bool first;
        using(new System.Threading.Mutex(true,"FragFrame.Setup",out first)){
            if(!first)return;
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Setup(Array.IndexOf(args,"/update")>=0));
        }
    }
}
