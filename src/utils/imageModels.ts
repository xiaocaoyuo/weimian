import { ApiConfig, ImageGenProviderType, ImageParamFieldSpec } from '../types';
import { isNaiConfigured } from './nai';

export interface FetchedImageModel {
  id: string;
  label?: string;
  /** Optional parameter schema returned by a custom/relay API endpoint */
  params?: ImageParamFieldSpec[];
}

export const COMMON_IMAGE_SIZES = [
  '1024x1024',
  '768x1024',
  '1024x768',
  '832x1216',
  '1216x832',
  '1024x1792',
  '1792x1024',
  '1024x1536',
  '1536x1024',
];

/**
 * Parse optional dynamic parameter metadata returned by a /models endpoint.
 */
export function parseRemoteModelParamSchema(raw: unknown): ImageParamFieldSpec[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  const source =
    (obj.parameters && typeof obj.parameters === 'object' ? obj.parameters : null) ||
    (obj.input_schema && typeof obj.input_schema === 'object' ? obj.input_schema : null) ||
    (obj.schema && typeof obj.schema === 'object' ? obj.schema : null);

  if (!source) return [];

  // Array form: [{ key/name, label, type, options, min, max, step, default }]
  if (Array.isArray(source)) {
    const out: ImageParamFieldSpec[] = [];
    for (const item of source) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const key = String(rec.key || rec.name || '').trim();
      if (!key) continue;
      const rawType = String(rec.type || 'string').toLowerCase();
      const options = Array.isArray(rec.options || rec.enum)
        ? ((rec.options || rec.enum) as unknown[]).map(opt => {
            if (opt && typeof opt === 'object') {
              const o = opt as Record<string, unknown>;
              const val = String(o.value ?? o.id ?? o.label ?? '');
              return { value: val, label: String(o.label ?? val) };
            }
            const val = String(opt);
            return { value: val, label: val };
          })
        : undefined;
      const type: ImageParamFieldSpec['type'] =
        options && options.length > 0
          ? 'select'
          : rawType === 'number' || rawType === 'integer' || rawType === 'float'
            ? 'number'
            : rawType === 'boolean' || rawType === 'bool'
              ? 'boolean'
              : 'string';
      out.push({
        key,
        label: String(rec.label || key),
        type,
        defaultValue:
          typeof rec.default === 'string' || typeof rec.default === 'number' || typeof rec.default === 'boolean'
            ? rec.default
            : undefined,
        options,
        min: typeof rec.min === 'number' ? rec.min : undefined,
        max: typeof rec.max === 'number' ? rec.max : undefined,
        step: typeof rec.step === 'number' ? rec.step : undefined,
        placeholder: typeof rec.placeholder === 'string' ? rec.placeholder : undefined,
        description: typeof rec.description === 'string' ? rec.description : undefined,
      });
    }
    return out;
  }

  // JSON Schema properties form: { properties: { steps: { type: 'integer', minimum: 1, ... } } }
  const sourceRec = source as Record<string, unknown>;
  const props =
    sourceRec.properties && typeof sourceRec.properties === 'object'
      ? (sourceRec.properties as Record<string, unknown>)
      : sourceRec;

  const out: ImageParamFieldSpec[] = [];
  for (const [key, def] of Object.entries(props)) {
    if (!key || ['prompt', 'model', 'n'].includes(key)) continue;
    if (!def || typeof def !== 'object') continue;
    const d = def as Record<string, unknown>;
    const rawType = String(d.type || 'string').toLowerCase();
    const enumArr = Array.isArray(d.enum) ? d.enum : Array.isArray(d.options) ? d.options : undefined;
    const options = enumArr
      ? enumArr.map(v => {
          if (v && typeof v === 'object') {
            const o = v as Record<string, unknown>;
            const val = String(o.value ?? o.id ?? o.label ?? '');
            return { value: val, label: String(o.label ?? val) };
          }
          const val = String(v);
          return { value: val, label: val };
        })
      : undefined;
    const type: ImageParamFieldSpec['type'] =
      options && options.length > 0
        ? 'select'
        : rawType === 'number' || rawType === 'integer' || rawType === 'float'
          ? 'number'
          : rawType === 'boolean' || rawType === 'bool'
            ? 'boolean'
            : 'string';
    out.push({
      key,
      label: String(d.title || d.label || key),
      type,
      defaultValue:
        typeof d.default === 'string' || typeof d.default === 'number' || typeof d.default === 'boolean'
          ? d.default
          : undefined,
      options,
      min: typeof d.minimum === 'number' ? d.minimum : typeof d.min === 'number' ? d.min : undefined,
      max: typeof d.maximum === 'number' ? d.maximum : typeof d.max === 'number' ? d.max : undefined,
      step: typeof d.multipleOf === 'number' ? d.multipleOf : typeof d.step === 'number' ? d.step : undefined,
      placeholder: typeof d.placeholder === 'string' ? d.placeholder : undefined,
      description: typeof d.description === 'string' ? d.description : undefined,
    });
  }
  return out;
}

/**
 * Dynamically resolve suggested parameter fields strictly based on the selected provider/model
 * and any remote schema returned by the API. Never forces hardcoded NAI parameters on other models
 * and never locks mandatory defaults when the user leaves fields empty.
 */
export function resolveDynamicImageParamSpecs(params: {
  provider?: ImageGenProviderType;
  endpoint?: string;
  model?: string;
  remoteSchema?: ImageParamFieldSpec[];
}): ImageParamFieldSpec[] {
  if (params.remoteSchema && params.remoteSchema.length > 0) {
    return params.remoteSchema;
  }

  const provider = params.provider || 'pollinations';
  const model = (params.model || '').trim().toLowerCase();

  // If user left model empty and isn't explicitly on a known provider schema, stay generic (no forced params)
  if (!model && provider === 'custom') {
    return [
      { key: 'negative_prompt', label: '负面提示词 (negative_prompt)', type: 'string', placeholder: '选填，留空不发送' },
      { key: 'seed', label: '随机种子 (seed)', type: 'number', placeholder: '选填，留空随机' },
    ];
  }

  // NovelAI / NAI-compatible model explicitly selected
  if (
    isNaiConfigured({
      imageProvider: provider,
      imageEndpoint: params.endpoint,
      imageModel: params.model,
    })
  ) {
    return [
      { key: 'sampler', label: '采样器 (sampler)', type: 'string', placeholder: '留空由接口默认（可自填如 k_euler_ancestral）' },
      { key: 'noise_schedule', label: '噪声表 (noise_schedule)', type: 'string', placeholder: '留空由接口默认（可自填如 karras）' },
      { key: 'steps', label: '步数 (steps)', type: 'number', min: 1, max: 100, step: 1, placeholder: '留空由接口默认' },
      { key: 'scale', label: 'CFG 引导 (scale)', type: 'number', min: 0, max: 30, step: 0.5, placeholder: '留空由接口默认' },
      { key: 'cfg_rescale', label: 'CFG Rescale (cfg_rescale)', type: 'number', min: 0, max: 1, step: 0.05, placeholder: '留空由接口默认' },
      { key: 'seed', label: '随机种子 (seed)', type: 'number', min: 0, step: 1, placeholder: '留空随机' },
      { key: 'skip_cfg_above_sigma', label: 'Variety+ / skip_cfg_above_sigma', type: 'number', min: 0, step: 0.1, placeholder: '留空不启用' },
      { key: 'negative_prompt', label: '负面提示词 (negative_prompt)', type: 'string', placeholder: '选填，留空不强塞默认词' },
    ];
  }

  // OpenAI gpt-image family
  if (model.includes('gpt-image')) {
    return [
      {
        key: 'quality',
        label: '画质 (quality)',
        type: 'select',
        options: [
          { value: 'auto', label: 'auto' },
          { value: 'low', label: 'low' },
          { value: 'medium', label: 'medium' },
          { value: 'high', label: 'high' },
        ],
      },
      {
        key: 'background',
        label: '背景 (background)',
        type: 'select',
        options: [
          { value: 'auto', label: 'auto' },
          { value: 'opaque', label: 'opaque' },
          { value: 'transparent', label: 'transparent' },
        ],
      },
      {
        key: 'output_format',
        label: '输出格式 (output_format)',
        type: 'select',
        options: [
          { value: 'png', label: 'png' },
          { value: 'jpeg', label: 'jpeg' },
          { value: 'webp', label: 'webp' },
        ],
      },
    ];
  }

  // OpenAI DALL-E family
  if (model.includes('dall-e') || (provider === 'openai' && !model)) {
    return [
      {
        key: 'quality',
        label: '画质 (quality)',
        type: 'select',
        options: [
          { value: 'standard', label: 'standard' },
          { value: 'hd', label: 'hd' },
        ],
      },
      {
        key: 'style',
        label: '风格 (style)',
        type: 'select',
        options: [
          { value: 'vivid', label: 'vivid' },
          { value: 'natural', label: 'natural' },
        ],
      },
    ];
  }

  // SiliconFlow / FLUX / Kolors / SDXL / SD families
  if (
    provider === 'siliconflow' ||
    /flux|kolors|sdxl|stable-diffusion|recraft|ideogram|seedream|imagen|wanx/.test(model)
  ) {
    return [
      { key: 'negative_prompt', label: '负面提示词 (negative_prompt)', type: 'string', placeholder: '选填' },
      { key: 'num_inference_steps', label: '推理步数 (num_inference_steps)', type: 'number', min: 1, max: 100, step: 1, placeholder: '留空由接口默认' },
      { key: 'guidance_scale', label: '引导系数 (guidance_scale)', type: 'number', min: 0, max: 30, step: 0.5, placeholder: '留空由接口默认' },
      { key: 'seed', label: '随机种子 (seed)', type: 'number', min: 0, step: 1, placeholder: '留空随机' },
    ];
  }

  // Pollinations free endpoint
  if (provider === 'pollinations') {
    return [
      { key: 'seed', label: '随机种子 (seed)', type: 'number', min: 0, step: 1, placeholder: '留空随机' },
      { key: 'enhance', label: '提示词增强 (enhance)', type: 'boolean' },
      { key: 'nologo', label: '隐藏水印 (nologo)', type: 'boolean', defaultValue: true },
    ];
  }

  // Generic custom model fallback: minimal optional fields only
  return [
    { key: 'negative_prompt', label: '负面提示词 (negative_prompt)', type: 'string', placeholder: '选填，留空不发送' },
    { key: 'seed', label: '随机种子 (seed)', type: 'number', placeholder: '选填，留空随机' },
  ];
}

/**
 * Cleanly extract user-supplied dynamic parameters from ApiConfig without injecting hardcoded NAI defaults.
 */
export function collectConfiguredImageCustomParams(
  apiConfig: ApiConfig,
  overrides?: {
    negativePrompt?: string;
    customParams?: Record<string, string | number | boolean>;
  }
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};

  if (apiConfig.imageCustomParams && typeof apiConfig.imageCustomParams === 'object') {
    for (const [k, v] of Object.entries(apiConfig.imageCustomParams)) {
      const key = k.trim();
      if (!key || v === undefined || v === null) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      out[key] = typeof v === 'string' ? v.trim() : v;
    }
  }

  // Backward-compatible mapping only if the user explicitly set legacy fields
  if (apiConfig.imageSampler?.trim() && out.sampler === undefined) {
    out.sampler = apiConfig.imageSampler.trim();
  }
  if (apiConfig.imageNoiseSchedule?.trim() && out.noise_schedule === undefined) {
    out.noise_schedule = apiConfig.imageNoiseSchedule.trim();
  }
  if (typeof apiConfig.imageSteps === 'number' && apiConfig.imageSteps > 0 && out.steps === undefined) {
    out.steps = apiConfig.imageSteps;
  }
  if (typeof apiConfig.imageScale === 'number' && apiConfig.imageScale > 0 && out.scale === undefined) {
    out.scale = apiConfig.imageScale;
  }
  if (typeof apiConfig.imageCfgRescale === 'number' && apiConfig.imageCfgRescale > 0 && out.cfg_rescale === undefined) {
    out.cfg_rescale = apiConfig.imageCfgRescale;
  }
  if (typeof apiConfig.imageSeed === 'number' && apiConfig.imageSeed > 0 && out.seed === undefined) {
    out.seed = apiConfig.imageSeed;
  }

  if (overrides?.customParams) {
    for (const [k, v] of Object.entries(overrides.customParams)) {
      const key = k.trim();
      if (!key || v === undefined || v === null) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      out[key] = typeof v === 'string' ? v.trim() : v;
    }
  }

  const neg =
    overrides?.negativePrompt !== undefined
      ? overrides.negativePrompt.trim()
      : (apiConfig.imageNegativePrompt || '').trim();
  if (neg && out.negative_prompt === undefined) {
    out.negative_prompt = neg;
  }

  return out;
}
