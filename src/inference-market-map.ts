// Manually transcribed from the user-provided inference market map. Not live supplier evidence.
export const MARKET_MAP_URL = "https://lnkd.in/p/ejfy9jFW";
export const MARKET_MAP_IMPORTED_AT = "2026-12-02T19:10:04.000Z"; // import date only; original publication time unverified
export const MARKET_MAP_GROUPS = {
  "foundation_models": [
    "OpenAI",
    "Anthropic",
    "Meta",
    "Mistral AI",
    "DeepSeek",
    "Moonshot AI",
    "Alibaba (Qwen)",
    "Z.ai",
    "MiniMax",
    "Cohere",
    "AI21 Labs",
    "Baidu",
    "xAI (SpaceX)",
    "Tencent",
    "Xiaomi",
    "StepFun",
    "Thinking Machines"
  ],
  "cloud_hyperscalers": [
    "AWS",
    "Google Cloud",
    "Microsoft Azure",
    "Oracle Cloud"
  ],
  "gpu_clouds_distributed": [
    "CoreWeave",
    "Nebius",
    "Lambda",
    "Crusoe",
    "Nscale",
    "Vultr",
    "TensorWave",
    "Aethir",
    "io.net",
    "Vast.ai",
    "DigitalOcean",
    "Fluidstack",
    "OVHcloud",
    "Voltage Park"
  ],
  "data_center_chips": [
    "NVIDIA",
    "AMD",
    "Cerebras",
    "Groq",
    "SambaNova",
    "d-Matrix",
    "FuriosaAI",
    "Tenstorrent",
    "Etched",
    "Positron",
    "Rebellions",
    "MatX"
  ],
  "edge_hardware": [
    "Apple",
    "Qualcomm",
    "MediaTek",
    "Halo (Microchip)",
    "Axelera AI",
    "SiMa.ai",
    "Ambarella",
    "NXP",
    "Intel",
    "Arm",
    "DEEPX",
    "Syntiant",
    "Kneron"
  ],
  "inference_hosting": [
    "Baseten",
    "Fireworks AI",
    "Together AI",
    "Modal",
    "RunPod",
    "DeepInfra",
    "fal",
    "Hugging Face",
    "Novita AI",
    "Featherless AI",
    "Hyperbolic",
    "Anyscale",
    "Modular (BentoML)",
    "Scaleway",
    "Cerebrium",
    "GM Cloud",
    "SiliconFlow",
    "Chutes",
    "inference.net",
    "Beam"
  ],
  "specialized_models": [
    "Liquid AI",
    "Fastino",
    "NuMind",
    "Nomic",
    "Jina AI (Elastic)",
    "Mixedbread",
    "Cartesia",
    "Deepgram",
    "ElevenLabs",
    "Arcee AI",
    "Voyage AI (MongoDB)",
    "AssemblyAI",
    "Rime"
  ],
  "edge_distributed_local": [
    "ZeroGPU",
    "Cloudflare",
    "Akamai",
    "Cactus",
    "Ollama",
    "LM Studio",
    "Jan (Menlo)",
    "Edge0",
    "Exo Labs",
    "NobodyWho"
  ],
  "routing_serving_optimization": [
    "OpenRouter",
    "Portkey",
    "LiteLLM",
    "Kong",
    "Vercel",
    "Martian",
    "Not Diamond",
    "Unsloth",
    "Inferact",
    "RadixArk",
    "Red Hat",
    "SqueezeBits",
    "Requesty",
    "Maxim AI"
  ],
  "enterprise_inference": [
    "IBM",
    "Databricks",
    "Snowflake"
  ]
} as const;
const adapters: Partial<Record<string, string>> = { "OpenRouter": "openrouter", "Lambda": "lambda", "Vast.ai": "vast", "RunPod": "runpod", "DeepInfra": "deepinfra", "ZeroGPU": "zerogpu_ai" };
export function marketMapLeads() {
  return Object.entries(MARKET_MAP_GROUPS).flatMap(([category, names]) => names.map(name => ({
    name, category, directAdapter: adapters[name] ?? null,
    // Hugging Face ZeroGPU Spaces and the independent company ZeroGPU are distinct.
    note: name === "ZeroGPU" ? "independent company; not Hugging Face ZeroGPU Spaces" :
      name === "Hugging Face" ? "existing zerogpu adapter covers Spaces metadata only" : null,
  })));
}
