const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
const IMAGE_BACKEND = (process.env.IMAGE_BACKEND || "comfy").toLowerCase();
const COMFY_URL = (process.env.COMFY_URL || "http://127.0.0.1:8188").replace(/\/$/, "");

const PUBLIC_DIR = __dirname;
const MAX_BODY_SIZE = 60 * 1024 * 1024;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml"
};

const modePrompts = {
  realistic:
    "Transform the reference into a believable live-action realization. Preserve identity, hairstyle, outfit colors, silhouette, and key accessories while making anatomy, materials, lighting, and environment physically plausible.",
  figure:
    "Transform the reference into a premium collectible figure render. Preserve the oversized chibi proportions if present, including large head and compact body. Use realistic PVC/resin materials, clean studio lighting, a display base, and refined toy-like sculpting.",
  pose:
    "Create a new image where the subject from the main reference performs the pose from the pose reference. Preserve the subject's face, hair, outfit identity, colors, and character details. Match the pose, gesture, camera angle, and body orientation from the pose image.",
  cinematic3d:
    "Transform the reference into a high-end 3D cinematic character render. Preserve identity and costume details while adding realistic depth, volumetric lighting, physically based materials, and game cinematic quality.",
  turnaround:
    "Create a clean character turnaround sheet with front, side, and back views of the same subject. Preserve identity, proportions, outfit, colors, and accessories consistently across all views.",
  model3d:
    "Create a production concept sheet for an image-to-3D model workflow. Show orthographic front, side, back, and three-quarter views, material notes, topology-friendly shapes, and clear separation of hair, clothing, accessories, and body volumes."
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        reject(new Error("업로드 용량이 너무 큽니다. 이미지는 합쳐서 60MB 이하로 줄여주세요."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function dataUrlToBlob(dataUrl, fallbackName) {
  const match = /^data:(.+?);base64,(.+)$/.exec(dataUrl || "");
  if (!match) {
    throw new Error(`${fallbackName} 이미지 형식이 올바르지 않습니다.`);
  }

  const mime = match[1];
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const bytes = Buffer.from(match[2], "base64");
  return {
    blob: new Blob([bytes], { type: mime }),
    filename: `${fallbackName}.${ext}`
  };
}

function buildPrompt(input) {
  const base = modePrompts[input.mode] || modePrompts.realistic;
  const extra = String(input.prompt || "").trim();
  const realism = Number(input.realism || 70);
  const fidelity = Number(input.fidelity || 75);
  const style = input.style || "balanced";
  const output = input.output || "image";

  const styleText = {
    balanced: "balanced realism and character fidelity",
    photo: "photorealistic camera image with natural skin, fabric, and lens behavior",
    toy: "premium commercial collectible figure product render",
    game: "high-end game cinematic render with detailed materials",
    studio: "clean studio render with soft shadows and inspection-friendly details"
  }[style] || "balanced realism and character fidelity";

  const qualityText = [
    "masterpiece quality",
    "sharp focus",
    "clean composition",
    "professional lighting",
    "high detail",
    "coherent anatomy",
    "polished final render"
  ].join(", ");

  const modeBoost = {
    figure:
      "Premium collectible figure based on the reference person or character, cute stylized caricature likeness, oversized head, compact body, smooth PVC and resin material, product photography, visible display base, centered figurine. If the reference is a close-up portrait, make a bobblehead or bust figure on a base while preserving facial likeness; do not make a generic robot.",
    cinematic3d:
      "High-end 3D character render, full character framing, physically based materials, cinematic depth, detailed costume surfaces, game trailer quality.",
    realistic:
      "Believable live-action transformation with natural materials, realistic camera behavior, grounded lighting, coherent face and body.",
    pose:
      "Pose transfer priority: match the pose reference while preserving the main subject, full-body framing when possible, coherent limbs and hands.",
    turnaround:
      "Consistent character sheet, clean full-body views, orthographic front side and back, design readable for production.",
    model3d:
      "Production-ready multi-view concept sheet, orthographic clarity, topology-friendly shapes, clear materials and separated costume parts."
  }[input.mode] || "";

  return [
    qualityText,
    modeBoost,
    base,
    `Style target: ${styleText}.`,
    `Realism strength: ${realism}/100. Reference fidelity: ${fidelity}/100.`,
    output === "blueprint"
      ? "Prioritize structured concept output that can guide a 3D artist or image-to-3D pipeline."
      : "Return one polished final image, not a collage, unless the selected mode explicitly asks for multiple views.",
    "Avoid changing recognizable identity details unless needed for the selected transformation. Keep the result non-explicit and production-ready.",
    extra ? `User direction: ${extra}` : ""
  ].filter(Boolean).join("\n");
}

function demoResult(input, prompt) {
  return {
    ok: true,
    demo: true,
    prompt,
    image: null,
    message:
      "OPENAI_API_KEY가 설정되지 않아 실제 생성 대신 워크플로우 미리보기로 실행했습니다. 키를 설정하고 다시 실행하면 결과 이미지가 생성됩니다.",
    nextSteps: input.mode === "model3d"
      ? [
          "이 모드는 3D 모델 파일 자체보다는 3D 제작용 컨셉시트를 생성합니다.",
          "실제 OBJ/GLB/STL 생성을 원하면 Meshy, Tripo, Rodin 같은 image-to-3D API를 추가로 연결하세요."
        ]
      : []
  };
}

async function callOpenAI(input, prompt) {
  if (!input.primaryImage) {
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: OPENAI_IMAGE_MODEL,
        prompt,
        size: input.size || "1024x1024",
        quality: input.quality || "medium"
      })
    });

    return readOpenAIImageResponse(response, prompt);
  }

  const form = new FormData();
  form.append("model", OPENAI_IMAGE_MODEL);
  form.append("prompt", prompt);
  form.append("size", input.size || "1024x1024");
  form.append("quality", input.quality || "medium");

  const primary = dataUrlToBlob(input.primaryImage, "primary-reference");
  form.append("image[]", primary.blob, primary.filename);

  if (input.poseImage) {
    const pose = dataUrlToBlob(input.poseImage, "pose-reference");
    form.append("image[]", pose.blob, pose.filename);
  }

  const response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: form
  });

  return readOpenAIImageResponse(response, prompt);
}

function comfyHeaders(extra = {}) {
  return {
    ...extra
  };
}

async function fetchComfy(pathname, options = {}) {
  const response = await fetch(`${COMFY_URL}${pathname}`, {
    ...options,
    headers: comfyHeaders(options.headers)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `ComfyUI 요청 실패: ${response.status}`);
  }

  return response;
}

async function getComfyCheckpoint() {
  const response = await fetchComfy("/object_info/CheckpointLoaderSimple");
  const info = await response.json();
  const names = info.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];

  if (!names.length) {
    throw new Error("ComfyUI에 체크포인트 모델이 없습니다. models/checkpoints 폴더에 SDXL 모델을 넣고 ComfyUI를 다시 켜주세요.");
  }

  const preferred = names.find((name) => /sdxl|juggernaut|realvis|dreamshaper|pony/i.test(name));
  return preferred || names[0];
}

async function getComfyLora() {
  try {
    const response = await fetchComfy("/object_info/LoraLoader");
    const info = await response.json();
    const names = info.LoraLoader?.input?.required?.lora_name?.[0] || [];
    return names.find((name) => /toy|figure|3d/i.test(name)) || "";
  } catch {
    return "";
  }
}

async function uploadToComfy(dataUrl) {
  const image = dataUrlToBlob(dataUrl, "draw-ai-reference");
  const form = new FormData();
  form.append("image", image.blob, image.filename);
  form.append("overwrite", "true");

  const response = await fetchComfy("/upload/image", {
    method: "POST",
    body: form
  });
  const payload = await response.json();
  return payload.name || image.filename;
}

function getModeNegativePrompt(input) {
  const common = "low quality, worst quality, blurry, distorted, extra fingers, missing fingers, bad hands, bad anatomy, watermark, logo, text, jpeg artifacts, deformed face, duplicate, mutated, messy background, cropped subject";
  if (input.mode === "figure") {
    return `${common}, generic robot, blank face, faceless toy, real human portrait, passport photo, human skin pores, realistic face photo, normal person photo, uncanny realism, melted plastic, broken toy, asymmetrical eyes, flat 2d sprite, paper cutout`;
  }
  if (input.mode === "realistic") {
    return `${common}, cartoon flat shading, plastic skin, doll-like face unless requested`;
  }
  return common;
}

function buildComfyWorkflow({ input, prompt, checkpoint, lora, uploadedName }) {
  const seed = Math.floor(Math.random() * 9007199254740991);
  const useUploadedLatent = Boolean(uploadedName);
  const width = input.size === "1536x1024" ? 1216 : 1024;
  const height = input.size === "1024x1536" ? 1216 : 1024;
  const finalWidth = input.size === "1536x1024" ? 1536 : input.size === "1024x1536" ? 1024 : 1280;
  const finalHeight = input.size === "1024x1536" ? 1536 : input.size === "1536x1024" ? 1024 : 1280;
  const steps = input.mode === "figure" || input.mode === "cinematic3d" ? 36 : 30;
  const cfg = input.mode === "realistic" ? 6.5 : input.mode === "figure" ? 8 : 7;
  const denoise = useUploadedLatent
    ? input.mode === "figure"
      ? 0.62
      : Math.max(0.35, Math.min(0.82, (100 - Number(input.fidelity || 75)) / 100 + 0.28))
    : 1;
  const secondPassDenoise = input.mode === "figure" ? 0.34 : input.mode === "cinematic3d" ? 0.28 : 0.22;

  const modelOut = lora && (input.mode === "figure" || input.mode === "cinematic3d")
    ? ["13", 0]
    : ["1", 0];
  const clipOut = lora && (input.mode === "figure" || input.mode === "cinematic3d")
    ? ["13", 1]
    : ["1", 1];

  const workflow = {
    "1": {
      class_type: "CheckpointLoaderSimple",
      inputs: { ckpt_name: checkpoint }
    },
    "2": {
      class_type: "CLIPTextEncode",
      inputs: { text: prompt, clip: clipOut }
    },
    "3": {
      class_type: "CLIPTextEncode",
      inputs: { text: getModeNegativePrompt(input), clip: clipOut }
    },
    "4": {
      class_type: "KSampler",
      inputs: {
        seed,
        steps,
        cfg,
        sampler_name: "dpmpp_2m",
        scheduler: "karras",
        denoise,
        model: modelOut,
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: useUploadedLatent ? ["8", 0] : ["5", 0]
      }
    },
    "10": {
      class_type: "LatentUpscale",
      inputs: {
        samples: ["4", 0],
        upscale_method: "bislerp",
        width: finalWidth,
        height: finalHeight,
        crop: "disabled"
      }
    },
    "11": {
      class_type: "KSampler",
      inputs: {
        seed: seed + 1,
        steps: 16,
        cfg,
        sampler_name: "dpmpp_2m",
        scheduler: "karras",
        denoise: secondPassDenoise,
        model: modelOut,
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: ["10", 0]
      }
    },
    "6": {
      class_type: "VAEDecode",
      inputs: { samples: ["11", 0], vae: ["1", 2] }
    },
    "7": {
      class_type: "SaveImage",
      inputs: { filename_prefix: "DrawAI", images: ["6", 0] }
    }
  };

  if (lora && (input.mode === "figure" || input.mode === "cinematic3d")) {
    workflow["13"] = {
      class_type: "LoraLoader",
      inputs: {
        model: ["1", 0],
        clip: ["1", 1],
        lora_name: lora,
        strength_model: input.mode === "figure" ? 0.8 : 0.55,
        strength_clip: input.mode === "figure" ? 0.65 : 0.45
      }
    };
  }

  if (useUploadedLatent) {
    workflow["5"] = {
      class_type: "EmptyLatentImage",
      inputs: { width, height, batch_size: 1 }
    };
    workflow["8"] = {
      class_type: "VAEEncode",
      inputs: { pixels: ["12", 0], vae: ["1", 2] }
    };
    workflow["9"] = {
      class_type: "LoadImage",
      inputs: { image: uploadedName }
    };
    workflow["12"] = {
      class_type: "ImageScale",
      inputs: {
        image: ["9", 0],
        upscale_method: "lanczos",
        width,
        height,
        crop: "center"
      }
    };
  } else {
    workflow["5"] = {
      class_type: "EmptyLatentImage",
      inputs: { width, height, batch_size: 1 }
    };
  }

  return workflow;
}

async function pollComfyHistory(promptId) {
  const started = Date.now();
  while (Date.now() - started < 180000) {
    const response = await fetchComfy(`/history/${encodeURIComponent(promptId)}`);
    const history = await response.json();
    const entry = history[promptId];

    if (entry?.outputs) {
      for (const output of Object.values(entry.outputs)) {
        const image = output.images?.[0];
        if (image) return image;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  throw new Error("ComfyUI 생성 시간이 너무 오래 걸립니다. ComfyUI 화면에서 진행 상태를 확인해주세요.");
}

async function callComfy(input, prompt) {
  try {
    await fetchComfy("/system_stats");
  } catch {
    return {
      ok: true,
      demo: true,
      backend: "comfy",
      prompt,
      image: null,
      message: "ComfyUI가 아직 켜져 있지 않습니다. ComfyUI를 실행한 뒤 다시 생성해 주세요."
    };
  }

  const checkpoint = await getComfyCheckpoint();
  const lora = await getComfyLora();
  const uploadedName = input.primaryImage ? await uploadToComfy(input.primaryImage) : "";
  const workflow = buildComfyWorkflow({ input, prompt, checkpoint, lora, uploadedName });
  const response = await fetchComfy("/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow })
  });
  const queued = await response.json();
  const image = await pollComfyHistory(queued.prompt_id);
  const params = new URLSearchParams({
    filename: image.filename,
    subfolder: image.subfolder || "",
    type: image.type || "output"
  });

  return {
    ok: true,
    demo: false,
    backend: "comfy",
    prompt,
    checkpoint,
    lora: lora || null,
    image: `/api/comfy-image?${params.toString()}`
  };
}

async function handleComfyImage(req, res) {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    const filename = requestUrl.searchParams.get("filename");
    if (!filename) {
      sendJson(res, 400, { ok: false, message: "filename이 필요합니다." });
      return;
    }

    const params = new URLSearchParams({
      filename,
      subfolder: requestUrl.searchParams.get("subfolder") || "",
      type: requestUrl.searchParams.get("type") || "output"
    });

    const response = await fetchComfy(`/view?${params.toString()}`);
    const contentType = response.headers.get("content-type") || "image/png";
    const buffer = Buffer.from(await response.arrayBuffer());
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": buffer.length,
      "Cache-Control": "no-store"
    });
    res.end(buffer);
  } catch (error) {
    sendJson(res, 500, { ok: false, message: error.message || "이미지를 불러오지 못했습니다." });
  }
}

async function readOpenAIImageResponse(response, prompt) {
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    const message = payload.error?.message || payload.raw || "OpenAI 이미지 생성 요청에 실패했습니다.";
    throw new Error(message);
  }

  const first = payload.data?.[0] || {};
  const image = first.b64_json
    ? `data:image/png;base64,${first.b64_json}`
    : first.url || null;

  return {
    ok: true,
    demo: false,
    prompt,
    image,
    usage: payload.usage || null,
    revisedPrompt: first.revised_prompt || null
  };
}

async function handleGenerate(req, res) {
  try {
    const body = await readBody(req);
    const input = JSON.parse(body || "{}");
    const prompt = buildPrompt(input);

    if (IMAGE_BACKEND === "openai" && !OPENAI_API_KEY) {
      sendJson(res, 200, demoResult(input, prompt));
      return;
    }

    const result = IMAGE_BACKEND === "openai"
      ? await callOpenAI(input, prompt)
      : await callComfy(input, prompt);
    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, 500, { ok: false, message: error.message || "알 수 없는 오류가 발생했습니다." });
  }
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const filePath = path.join(PUBLIC_DIR, urlPath === "/" ? "index.html" : urlPath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/generate") {
    handleGenerate(req, res);
    return;
  }

  if (req.method === "GET" && req.url.startsWith("/api/comfy-image")) {
    handleComfyImage(req, res);
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  res.writeHead(405);
  res.end("Method not allowed");
});

server.listen(PORT, () => {
  console.log(`Draw AI Studio running at http://localhost:${PORT}`);
});
