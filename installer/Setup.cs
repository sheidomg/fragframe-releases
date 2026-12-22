using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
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

public static class Package {
    public const string FFUrl="https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-full_build-shared.zip";
    public const string FFHash="d010a19b78d5eae62dca8d4c7f195acd56dae8ed6fb85f72821edd9437da2898";
    const string FFDir=@"tools\ffmpeg-master-latest-win64-gpl-shared";
    public const string Product="FragFrame";
    static void Check(Stream file,string expected) {
        using(var sha=SHA256.Create()){
            var actual=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
            if(actual!=expected)throw new InvalidDataException("Проверка SHA-256 не пройдена. Повторите загрузку.");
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
                    if(!rel.StartsWith("ffmpeg-9.1-full_build-shared/",StringComparison.Ordinal))throw new InvalidDataException("Неожиданный формат FFmpeg.");
                    rel=rel.Substring(rel.IndexOf('/')+1);
                }
                if(rel==""||rel.EndsWith("/"))continue;
                string file=Path.GetFullPath(Path.Combine(dest,rel));
                if(rel.Contains(":")||!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Путь за пределами установки.");
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using(var input=entry.Open())
                using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write)){
                    int count;
                    while((count=input.Read(buf,0,buf.Length))>0) {
                        output.Write(buf,0,count); done+=count;
                        int current=(ff?85:46)+(int)(done*(ff?14:38)/total);
                        if(current!=pct){pct=current; report(pct,ff?"Установка FFmpeg и FFprobe":"Установка редактора и компонентов");}
                    }
                    if(output.Length!=entry.Length)throw new InvalidDataException("Неполный файл "+entry.Name);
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
            if(response.ResponseUri.Scheme!="https")throw new InvalidDataException("Небезопасный адрес архива.");
            byte[] buf=new byte[131072]; int count,prev=-1;
            while((count=input.Read(buf,0,buf.Length))>0){
                output.Write(buf,0,count);
                if(output.Length>104990867)throw new InvalidDataException("Неверный размер архива FFmpeg.");
                int pct=3+(int)(output.Length*40/104990867);
                if(pct!=prev){prev=pct;report(pct,"Загрузка FFmpeg 9.1     "+output.Length/1048576+" / 100 МБ");}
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
        return file;
    }
    public static string Install(string root,string localArchive,Action<int,string> report) {
        if(report==null)report=(p,s)=>{};
        Directory.CreateDirectory(root);
        if(new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace<1400000000L)throw new IOException("Освободите 1,4 ГБ на диске.");
        string id=Guid.NewGuid().ToString("N");
        string dest=Path.Combine(root,Build.Version+"-"+id.Substring(0,10));
        string stage=Path.Combine(root,".setup-"+id);
        Directory.CreateDirectory(stage);
        try {
            report(1,"Проверка пакета");
            using(var app=typeof(Package).Assembly.GetManifestResourceStream("Studio.zip")){
                Check(app,Build.Hash);
                bool remote=!File.Exists(localArchive);
                if(remote){
                    report(3,"Соединение с GitHub");
                    localArchive=Path.Combine(stage,"ffmpeg.zip");
                    Download(localArchive,report);
                }
                using(var ff=File.OpenRead(localArchive)){
                    report(44,"Проверка SHA-256");
                    Check(ff,FFHash);
                    Extract(app,stage,false,report);
                    Extract(ff,Path.Combine(stage,FFDir),true,report);
                }
                if(remote)File.Delete(localArchive);
            }
            foreach(string item in new[]{Product+".exe",@"resources\app\main.cjs",@"tools\hlae\HLAE.exe",
                @"resources\mirv-pov\AfxHookSource2.dll",@"resources\reshade\ReShade64.dll",@"resources\demotools2\DemoTools2.dll",
                FFDir+@"\bin\ffmpeg.exe",FFDir+@"\bin\ffprobe.exe"})
                if(!File.Exists(Path.Combine(stage,item)))throw new InvalidDataException("Отсутствует "+item);
            Directory.Move(stage,dest);
            report(100,"Установка завершена");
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
        Text="Установка FragFrame";BackColor=Paper;ForeColor=Ink;DoubleBuffered=true;
        StartPosition=FormStartPosition.CenterScreen;ClientSize=new Size(658,430);
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Caption("FragFrame",91,26,310,32,16,Ink,true);
        Caption("WINDOWS   x64      /      "+Build.Version,403,26,220,32,12,Muted,true).TextAlign=ContentAlignment.MiddleRight;
        Caption("Установка FragFrame",34,101,500,51,35,Ink,true);
        Caption("Запись и монтаж хайлайтов CS2",36,154,490,28,17,Muted);
        Caption("HLAE    /    POV    /    ReShade    /    DemoTools2",36,198,590,26,15,Ink,true);
        Caption("FFmpeg и FFprobe загрузятся с GitHub  ·  100 МБ",36,226,600,26,14,Muted);
        Caption("Для текущего пользователя  ·  1,4 ГБ свободного места",36,279,535,28,14,Muted,false,state);
        Caption("",570,279,53,28,14,Blue,true,percent).TextAlign=ContentAlignment.MiddleRight;
        desktop.SetBounds(38,358,350,40);desktop.Text="  Создать ярлык на рабочем столе";desktop.Checked=true;
        desktop.Font=new Font("Segoe UI",10);Controls.Add(desktop);
        action.SetBounds(438,355,184,46);action.FlatStyle=FlatStyle.Flat;action.FlatAppearance.BorderSize=0;
        action.BackColor=Blue;action.ForeColor=Color.White;action.Text="Установить  →";action.Font=new Font("Segoe UI",11,FontStyle.Bold);
        using(var shape=new GraphicsPath()){
            shape.AddArc(0,0,46,46,90,180);shape.AddArc(138,0,46,46,270,180);
            shape.CloseFigure();action.Region=new Region(shape);
        }
        action.Cursor=Cursors.Hand;action.Click+=InstallClick;Controls.Add(action);AcceptButton=action;
        if(update){
            Text="Обновление FragFrame";desktop.Visible=false;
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
        busy=true;desktop.Enabled=action.Enabled=false;action.Text="Установка…";
        try{
            string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),Package.Product);
            string archive=Path.Combine(Application.StartupPath,"ffmpeg-9.1-full_build-shared.zip");
            exe=await Task.Run(()=>Package.Install(root,archive,Progress));
            // Список приложений меню «Пуск»: ярлык нужен всегда, даже без ярлыка на рабочем столе.
            try{Package.Link(Environment.GetFolderPath(Environment.SpecialFolder.Programs),exe);}
            catch(Exception){state.Text="FragFrame установлен. Добавить его в меню «Пуск» не удалось.";}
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
            }catch(Exception){state.Text="FragFrame установлен. Создать ярлык не удалось.";}
            desktop.Visible=false;action.Text="Открыть FragFrame";
            if(update){Process.Start(new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe)});busy=false;Close();}
        }catch(Exception e){
            state.Text="Не удалось установить компоненты";action.Text="Повторить";
            MessageBox.Show(this,e.Message+Environment.NewLine+"Если GitHub недоступен, положите проверенный архив ffmpeg-9.1-full_build-shared.zip рядом с установщиком.",Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);
        }finally{busy=false;action.Enabled=desktop.Enabled=true;}
    }
    [STAThread] public static void Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Setup(Array.IndexOf(args,"/update")>=0));
    }
}
