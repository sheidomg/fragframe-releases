// FragFrame.fx — собственные эффекты FRAGFRAME Studio для ReShade (MIT, (c) FRAGFRAME Studio).
// Туман по глубине, дождь, мокрые поверхности, молнии и DOF. Не использует сторонние заголовки.
// Глубина приходит от CS2 через аддон ReShade_advancedfx (HLAE); эффекты рисуются до HUD.
// Значения задаёт FRAGFRAME в FragFrame.ini перед запуском игры.

#ifndef RESHADE_DEPTH_LINEARIZATION_FAR_PLANE
	#define RESHADE_DEPTH_LINEARIZATION_FAR_PLANE 255.0
#endif
#ifndef RESHADE_DEPTH_INPUT_IS_REVERSED
	#define RESHADE_DEPTH_INPUT_IS_REVERSED 0
#endif

uniform float FF_Timer < source = "timer"; >;
uniform int   FF_Frame < source = "framecount"; >;
// Запись идёт медленнее реального времени: часы ускорили бы рябь, осадки и молнии. Время считается по кадрам записи.
uniform float FF_FrameMs < ui_min = 0.0; ui_max = 100.0; > = 0.0;
float FF_Time() { return FF_FrameMs > 0.0 ? (FF_Frame % 1000000) * FF_FrameMs : FF_Timer; }
// AdvancedFX supplies DEPTH directly while the generic ReShade depth add-on is disabled.
uniform float FF_Bloom < ui_min = 0.0; ui_max = 2.0; > = 0.0;
uniform bool  FF_FogOn < ui_label = "Fog"; > = false;
uniform float3 FF_FogColor < ui_type = "color"; ui_label = "Fog color"; > = float3(1.0, 1.0, 1.0);
uniform float FF_FogStart < ui_type = "drag"; ui_min = 0.0; ui_max = 20000.0; > = 100.0;
uniform float FF_FogEnd < ui_type = "drag"; ui_min = 1.0; ui_max = 20000.0; > = 1000.0;
uniform float FF_FogOpacity < ui_type = "drag"; ui_min = 0.0; ui_max = 1.0; > = 0.4;
uniform float FF_FarUnits < ui_type = "drag"; ui_min = 100.0; ui_max = 100000.0; ui_label = "Units at far plane"; > = 8000.0;

uniform bool  FF_RainOn < ui_label = "Rain"; > = false;
uniform float FF_RainIntensity < ui_type = "drag"; ui_min = 0.0; ui_max = 3.0; > = 1.25;
uniform bool  FF_SnowOn < ui_label = "Snow"; > = false;
uniform bool  FF_WorldOn < ui_label = "World color"; > = false;
uniform float3 FF_WorldColor < ui_type = "color"; > = float3(0.94, 0.94, 0.94);
uniform float FF_WorldIntensity < ui_type = "drag"; ui_min = 0.0; ui_max = 1.0; > = 1.0;
uniform float FF_WetRain < ui_type = "drag"; ui_min = 0.0; ui_max = 2.0; > = 1.0;
uniform bool  FF_WetOn < ui_label = "Wet surfaces"; > = false;
uniform float FF_WetCoverage < ui_type = "drag"; ui_min = 0.0; ui_max = 1.0; > = 0.9;
uniform float FF_WetSpeed < ui_type = "drag"; ui_min = 0.0; ui_max = 3.0; > = 1.25;
uniform bool  FF_LightningOn < ui_label = "Lightning"; > = false;
uniform float FF_LightningIntensity < ui_type = "drag"; ui_min = 0.0; ui_max = 8.0; > = 2.0;
uniform float FF_LightningInterval < ui_type = "drag"; ui_min = 1.0; ui_max = 60.0; > = 9.0;

uniform int   FF_DofMode < ui_type = "combo"; ui_items = "Off\0Soft\0Universal\0Strong\0"; > = 0;
uniform bool  FF_DofNear < ui_label = "Near DOF"; > = false;

texture FF_BackBufferTex : COLOR;
texture FF_DepthBufferTex : DEPTH;
texture FF_PassTex { Width = BUFFER_WIDTH; Height = BUFFER_HEIGHT; Format = RGBA16F; };
sampler FF_Back { Texture = FF_BackBufferTex; };
sampler FF_Depth { Texture = FF_DepthBufferTex; MagFilter = POINT; MinFilter = POINT; MipFilter = POINT; };
sampler FF_Pass { Texture = FF_PassTex; };

float FF_LinearDepth(float2 uv)
{
	float d = tex2Dlod(FF_Depth, float4(uv, 0.0, 0.0)).x;
#if RESHADE_DEPTH_INPUT_IS_REVERSED
	d = 1.0 - d;
#endif
	const float N = 1.0;
	d /= RESHADE_DEPTH_LINEARIZATION_FAR_PLANE - d * (RESHADE_DEPTH_LINEARIZATION_FAR_PLANE - N);
	return saturate(d);
}

float FF_Hash(float2 p)
{
	p = frac(p * float2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return frac(p.x * p.y);
}

// Мокрый пол. HLAE добавляет в глубину дым, и она там шумная, поэтому воду рисуем только на ровных
// горизонтальных плоскостях: на плоскости обратная глубина линейна по экрану, в дыму и на моделях нет.
float FF_InvZ(float2 uv)
{
	float d = tex2Dlod(FF_Depth, float4(uv, 0.0, 0.0)).x;
#if RESHADE_DEPTH_INPUT_IS_REVERSED
	return d;
#else
	return 1.0 - d;
#endif
}

static const float2 FF_Tan = float2(0.75 * BUFFER_WIDTH * BUFFER_RCP_HEIGHT, 0.75);
float2 FF_Ray(float2 uv) { return (uv * 2.0 - 1.0) * FF_Tan; }

// Наклон вдоль оси по той стороне, где поверхность ровная: так у силуэтов оружия и игроков нет каймы.
float2 FF_Side(float2 uv, float2 o, float w)
{
	float a1 = FF_InvZ(uv + o), a2 = FF_InvZ(uv + o * 2.0), a4 = FF_InvZ(uv + o * 4.0);
	return float2(a4 - w, max(abs(a2 + w - 2.0 * a1), abs(a4 + w - 2.0 * a2)));
}

float FF_Floor(float2 uv, float w, out float3 n)
{
	const float2 o = 2.0 * float2(BUFFER_RCP_WIDTH, BUFFER_RCP_HEIGHT);
	float2 l = FF_Side(uv, float2(-o.x, 0.0), w), r = FF_Side(uv, float2(o.x, 0.0), w);
	float2 t = FF_Side(uv, float2(0.0, -o.y), w), b = FF_Side(uv, float2(0.0, o.y), w);
	float2 g = float2(l.y < r.y ? -l.x : r.x, t.y < b.y ? -t.x : b.x) / (8.0 * o * FF_Tan);
	float2 ray = FF_Ray(uv);
	// ось Y направлена вниз: пол ближе к камере в нижней части кадра
	n = normalize(float3(g, w - dot(ray, g)) + 1e-9);
	float flat = 1.0 - smoothstep(0.002, 0.006, max(min(l.y, r.y), min(t.y, b.y)) / max(w, 1e-6));
	return flat * smoothstep(0.80, 0.93, n.y);
}

float3 FF_Wet(float2 uv, float3 col)
{
	float w = FF_InvZ(uv);
	float3 n;
	float wet = FF_Floor(uv, w, n) * FF_WetCoverage;
	if (wet <= 0.001)
		return col;
	// огонь, вспышки и искры прозрачны для глубины: не затемняем их
	wet *= 1.0 - smoothstep(0.70, 0.95, max(col.r, max(col.g, col.b)));
	float3 pos = float3(FF_Ray(uv), 1.0) / max(w, 1e-6);
	float t = FF_Time() * 0.0012 * FF_WetSpeed;
	float2 q = pos.xz * w * 40.0;
	n = normalize(n + float3(sin(q.x + t) + sin(q.y * 1.7 - t * 1.3), 0.0, cos(q.y + t * 0.8)) * 0.004 * FF_WetRain);
	float3 v = normalize(pos), r = reflect(v, n);
	float fresnel = 0.06 + 0.60 * pow(saturate(1.0 - abs(dot(v, n))), 3.0);
	float3 refl = 0.0;
	float hit = 0.0, len = pos.z * 0.03;
	float3 p = pos;
	[loop] for (int i = 0; i < 28; i++)
	{
		p += r * len;
		len *= 1.16;
		if (p.z <= 0.0) break;
		float2 s = (p.xy / p.z) / FF_Tan * 0.5 + 0.5;
		if (any(s < 0.0) || any(s > 1.0)) break;
		float zs = 1.0 / max(FF_InvZ(s), 1e-6);
		if (zs < p.z)
		{
			if (p.z - zs < len * 2.5)
			{
				float2 e = smoothstep(0.0, 0.12, s) * smoothstep(0.0, 0.12, 1.0 - s);
				refl = tex2Dlod(FF_Back, float4(s, 0.0, 0.0)).rgb;
				hit = e.x * e.y;
			}
			break;
		}
	}
	float3 dark = col * 0.88;
	return lerp(col, lerp(dark, refl, fresnel * hit), wet);
}

void FF_VS(in uint id : SV_VertexID, out float4 pos : SV_Position, out float2 uv : TEXCOORD)
{
	uv.x = (id == 2) ? 2.0 : 0.0;
	uv.y = (id == 1) ? 2.0 : 0.0;
	pos = float4(uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.0, 1.0);
}

// Оружие в руках рисуется в самом начале буфера глубины
float FF_WorldMask(float2 uv)
{
	return 1.0 - FF_InvZ(uv) > 0.12 ? 1.0 : 0.0;
}

float4 FF_EnvPS(float4 pos : SV_Position, float2 uv : TEXCOORD) : SV_Target
{
	float3 col = tex2D(FF_Back, uv).rgb;
	float depth = FF_LinearDepth(uv);
	bool sky = depth > 0.999;
    if (FF_Bloom > 0.0) {
        float3 halo = 0.0;
        [unroll] for (int j=0; j<24; j++) {
            float angle = 2.39996 * j;
            float2 offset = float2(cos(angle)*BUFFER_HEIGHT/BUFFER_WIDTH,sin(angle)) * (0.001 + 0.0009*j);
            float3 tap = tex2Dlod(FF_Back,float4(uv+offset,0,0)).rgb;
            halo += tap * smoothstep(0.48,0.93,dot(tap,float3(0.2126,0.7152,0.0722)));
        }
        col += halo * (FF_Bloom / 24.0);
    }

	// цвет мира: небо и оружие в руках остаются прежними
	if (FF_WorldOn && !sky)
		col *= lerp(1.0, FF_WorldColor, FF_WorldIntensity * FF_WorldMask(uv));

	// мокрый пол
	if (FF_WetOn && !sky)
		col = FF_Wet(uv, col);

	// туман по расстоянию (небо не трогаем)
	if (FF_FogOn && !sky)
	{
		float dist = depth * FF_FarUnits;
		float f = saturate((dist - FF_FogStart) / max(1.0, FF_FogEnd - FF_FogStart)) * FF_FogOpacity;
		col = lerp(col, FF_FogColor, f);
	}

	// молнии: случайная вспышка в каждом интервале
	if (FF_LightningOn)
	{
		float t = FF_Time() * 0.001;
		float slot = floor(t / FF_LightningInterval);
		float at = FF_Hash(float2(slot, 7.13)) * FF_LightningInterval * 0.8;
		float dt = t - slot * FF_LightningInterval - at;
		float flash = (dt > 0.0) ? exp(-dt * 9.0) + 0.6 * exp(-max(0.0, dt - 0.18) * 12.0) * step(0.18, dt) : 0.0;
		float skyBoost = sky ? 1.0 : 0.35;
		col += flash * FF_LightningIntensity * 0.25 * skyBoost * float3(0.85, 0.9, 1.0);
	}

	// дождь: наклонные капли-штрихи, плотность от интенсивности
	if (FF_RainOn)
	{
		float rain = 0.0;
		[unroll] for (int layer = 0; layer < 3; layer++)
		{
			float scale = 90.0 + layer * 70.0;
			float speed = 2.2 + layer * 0.9;
			float2 p = float2(uv.x * scale + uv.y * 12.0, uv.y * scale * 0.14 - FF_Time() * 0.001 * speed * scale * 0.14);
			float2 cell = floor(p);
			float h = FF_Hash(cell + layer * 17.0);
			float on = step(1.0 - 0.18 * FF_RainIntensity, h);
			float2 f = frac(p);
			float streak = (1.0 - smoothstep(0.0, 0.06, abs(f.x - h))) * smoothstep(0.0, 0.25, f.y) * (1.0 - smoothstep(0.55, 1.0, f.y));
			float depthMask = step(0.02 + layer * 0.03, depth);
			rain += on * streak * (0.35 - layer * 0.08) * depthMask;
		}
		col = col * (1.0 - 0.12 * saturate(FF_RainIntensity)) + rain * float3(0.75, 0.8, 0.88);
	}
	// снег: три слоя хлопьев, дальние мельче и медленнее
	if (FF_SnowOn)
	{
		float snow = 0.0, t = FF_Time() * 0.001;
		[unroll] for (int k = 0; k < 4; k++)
		{
			float scale = 9.0 + k * 8.0;
			float2 p = float2(uv.x * BUFFER_WIDTH * BUFFER_RCP_HEIGHT, uv.y) * scale;
			p.y -= t * (2.6 + k * 0.9);
			p.x += sin(t * 0.7 + k * 2.1) * 0.6 + t * 0.35;
			float2 cell = floor(p);
			float h = FF_Hash(cell + k * 23.0), g = FF_Hash(cell.yx + k * 41.0);
			float2 c = 0.5 + float2(sin(t * 1.3 + h * 6.28) * 0.2, g * 0.5 - 0.25);
			float size = 0.05 + 0.06 * g;
			float on = step(1.0 - 0.30 * FF_RainIntensity, h);
			snow += on * (1.0 - smoothstep(size * 0.35, size, distance(frac(p), c))) * (0.75 - k * 0.12) * step(0.01 + k * 0.02, depth);
		}
		col = lerp(col, float3(0.95, 0.97, 1.0), saturate(snow));
	}
	return float4(col, 1.0);
}

float4 FF_DofPS(float4 pos : SV_Position, float2 uv : TEXCOORD) : SV_Target
{
	float3 base = tex2D(FF_Pass, uv).rgb;
	if (FF_DofMode == 0)
		return float4(base, 1.0);
	float radius = (FF_DofMode == 1) ? 2.5 : (FF_DofMode == 2) ? 4.5 : 8.0;
	// фокус — средняя глубина в центре кадра
	float focus = 0.0;
	[unroll] for (int k = 0; k < 5; k++)
		focus += FF_LinearDepth(float2(0.5 + (k - 2) * 0.02, 0.5));
	focus /= 5.0;
	float depth = FF_LinearDepth(uv);
	float diff = depth - focus;
	if (!FF_DofNear)
		diff = max(diff, 0.0);
	float coc = saturate(abs(diff) / max(0.002, focus * 0.6)) * radius;
	if (coc < 0.3)
		return float4(base, 1.0);
	float3 acc = base;
	float w = 1.0;
	const float2 px = float2(BUFFER_RCP_WIDTH, BUFFER_RCP_HEIGHT);
	[unroll] for (int i = 0; i < 16; i++)
	{
		float a = i * 2.39996;
		float r = sqrt((i + 0.5) / 16.0) * coc;
		float2 o = float2(cos(a), sin(a)) * r * px;
		acc += tex2Dlod(FF_Pass, float4(uv + o, 0.0, 0.0)).rgb;
		w += 1.0;
	}
	return float4(acc / w, 1.0);
}

technique FragFrame < enabled = true; ui_label = "FRAGFRAME: окружение и DOF"; >
{
	pass Environment { VertexShader = FF_VS; PixelShader = FF_EnvPS; RenderTarget = FF_PassTex; }
	pass DepthOfField { VertexShader = FF_VS; PixelShader = FF_DofPS; }
}
