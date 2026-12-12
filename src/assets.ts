export type KitItem = { glb: string };

// prod: backend phục vụ kit dưới /kit của host API
export const KIT: string = import.meta.env.VITE_KIT_URL || `${import.meta.env.VITE_API_URL || ""}/kit`;

// chỉ GLB thường: bản .ktx2.glb (glb_ktx2 trong manifest) chậm hơn tới khung đầu và transcoder cần 'unsafe-eval' trong CSP
export const assetUrl = (item: KitItem) => `${KIT}/${item.glb}`;
