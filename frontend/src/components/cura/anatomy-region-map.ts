export type AnatomySex = 'male' | 'female';
export type AnatomySystem =
  | 'skin'
  | 'skeleton'
  | 'muscles'
  | 'organs'
  | 'vessels'
  | 'nerves'
  | 'joints';

export interface AnatomyCatalogEntry {
  key: string;
  label: string;
  system: AnatomySystem;
  category: string;
  color: string;
  anchor?: [number, number, number];
  anchorFemale?: [number, number, number];
  sex?: AnatomySex;
}

export const ANATOMY_MODEL_URLS: Record<AnatomySex, string> = {
  male: '/models/anatomy-male.glb',
  female: '/models/anatomy-female.glb',
};

export const ANATOMY_CATALOG_URL = '/models/catalog.json';

export const ANATOMY_ATTRIBUTION =
  'Anatomy: BodyParts3D © The Database Center for Life Science (CC BY 4.0); female organs: Human Reference Atlas 3D Reference Organs, HuBMAP (CC BY 4.0); female body: MakeHuman (CC0). Modified by open-anatomy-3d (CC BY 4.0).';

export const ANATOMY_LAYERS: {
  id: AnatomySystem;
  label: string;
  defaultOn: boolean;
}[] = [
  { id: 'skin', label: 'Skin', defaultOn: true },
  { id: 'skeleton', label: 'Skeleton', defaultOn: true },
  { id: 'organs', label: 'Organs', defaultOn: true },
  { id: 'joints', label: 'Joints', defaultOn: true },
  { id: 'muscles', label: 'Muscles', defaultOn: false },
  { id: 'vessels', label: 'Vessels', defaultOn: false },
  { id: 'nerves', label: 'Nerves', defaultOn: false },
];

export const DEFAULT_ANATOMY_LAYERS: Record<AnatomySystem, boolean> = {
  skin: true,
  skeleton: true,
  organs: true,
  joints: true,
  muscles: false,
  vessels: false,
  nerves: false,
};

const EXACT_MAP: Record<string, string> = {
  // Head / face
  skull: 'Head / face',
  brain: 'Head / face',
  cerebellum: 'Head / face',
  brainstem: 'Head / face',
  pituitary: 'Head / face',
  cranial_nerves: 'Head / face',
  arteries_head: 'Head / face',
  // Eyes
  eye_l: 'Eyes',
  eye_r: 'Eyes',
  // Ear / nose / throat
  larynx: 'Ear / nose / throat',
  pharynx: 'Ear / nose / throat',
  trachea: 'Ear / nose / throat',
  neck_muscles_l: 'Ear / nose / throat',
  neck_muscles_r: 'Ear / nose / throat',
  carotid_l: 'Ear / nose / throat',
  carotid_r: 'Ear / nose / throat',
  // Teeth / mouth
  teeth: 'Teeth / mouth',
  mandible: 'Teeth / mouth',
  tongue: 'Teeth / mouth',
  salivary_glands: 'Teeth / mouth',
  // Chest
  heart: 'Chest',
  lung_l: 'Chest',
  lung_r: 'Chest',
  ribs_l: 'Chest',
  ribs_r: 'Chest',
  sternum: 'Chest',
  chest_muscles_l: 'Chest',
  chest_muscles_r: 'Chest',
  bronchi: 'Chest',
  coronary_arteries: 'Chest',
  pulmonary_vessels: 'Chest',
  aorta: 'Chest',
  vena_cava_superior: 'Chest',
  esophagus: 'Chest',
  diaphragm: 'Chest',
  breast_l: 'Chest',
  breast_r: 'Chest',
  thymus: 'Chest',
  intercostals_l: 'Chest',
  intercostals_r: 'Chest',
  arteries_thorax: 'Chest',
  veins_thorax: 'Chest',
  // Abdomen
  liver: 'Abdomen',
  stomach: 'Abdomen',
  gallbladder: 'Abdomen',
  pancreas: 'Abdomen',
  spleen: 'Abdomen',
  kidney_l: 'Abdomen',
  kidney_r: 'Abdomen',
  adrenal_l: 'Abdomen',
  adrenal_r: 'Abdomen',
  small_intestine: 'Abdomen',
  colon: 'Abdomen',
  appendix: 'Abdomen',
  bladder: 'Abdomen',
  ureter_l: 'Abdomen',
  ureter_r: 'Abdomen',
  abdominal_muscles: 'Abdomen',
  uterus: 'Abdomen',
  ovary_l: 'Abdomen',
  ovary_r: 'Abdomen',
  fallopian_tubes: 'Abdomen',
  prostate: 'Abdomen',
  reproductive: 'Abdomen',
  pelvic_floor: 'Abdomen',
  vagina: 'Abdomen',
  arteries_abdomen: 'Abdomen',
  veins_abdomen: 'Abdomen',
  arteries_pelvis: 'Abdomen',
  veins_pelvis: 'Abdomen',
  vena_cava_inferior: 'Abdomen',
  // Back / neck
  spine_cervical: 'Back / neck',
  spine_thoracic: 'Back / neck',
  spine_lumbar: 'Back / neck',
  spinal_cord: 'Back / neck',
  back_muscles_l: 'Back / neck',
  back_muscles_r: 'Back / neck',
  trapezius_l: 'Back / neck',
  trapezius_r: 'Back / neck',
  scapula_l: 'Back / neck',
  scapula_r: 'Back / neck',
  // Shoulder / arm / hand
  clavicle_l: 'Shoulder / arm / hand',
  clavicle_r: 'Shoulder / arm / hand',
  shoulder_l: 'Shoulder / arm / hand',
  shoulder_r: 'Shoulder / arm / hand',
  shoulder_muscles_l: 'Shoulder / arm / hand',
  shoulder_muscles_r: 'Shoulder / arm / hand',
  rotator_cuff_l: 'Shoulder / arm / hand',
  rotator_cuff_r: 'Shoulder / arm / hand',
  deltoid_l: 'Shoulder / arm / hand',
  deltoid_r: 'Shoulder / arm / hand',
  humerus_l: 'Shoulder / arm / hand',
  humerus_r: 'Shoulder / arm / hand',
  upper_arm_muscles_l: 'Shoulder / arm / hand',
  upper_arm_muscles_r: 'Shoulder / arm / hand',
  elbow_l: 'Shoulder / arm / hand',
  elbow_r: 'Shoulder / arm / hand',
  forearm_l: 'Shoulder / arm / hand',
  forearm_r: 'Shoulder / arm / hand',
  forearm_muscles_l: 'Shoulder / arm / hand',
  forearm_muscles_r: 'Shoulder / arm / hand',
  wrist_l: 'Shoulder / arm / hand',
  wrist_r: 'Shoulder / arm / hand',
  hand_l: 'Shoulder / arm / hand',
  hand_r: 'Shoulder / arm / hand',
  hand_muscles_l: 'Shoulder / arm / hand',
  hand_muscles_r: 'Shoulder / arm / hand',
  arteries_arm_l: 'Shoulder / arm / hand',
  arteries_arm_r: 'Shoulder / arm / hand',
  veins_arm_l: 'Shoulder / arm / hand',
  veins_arm_r: 'Shoulder / arm / hand',
  // Knee / leg
  femur_l: 'Knee / leg',
  femur_r: 'Knee / leg',
  quadriceps_l: 'Knee / leg',
  quadriceps_r: 'Knee / leg',
  hamstrings_l: 'Knee / leg',
  hamstrings_r: 'Knee / leg',
  adductors_l: 'Knee / leg',
  adductors_r: 'Knee / leg',
  knee_l: 'Knee / leg',
  knee_r: 'Knee / leg',
  patella_l: 'Knee / leg',
  patella_r: 'Knee / leg',
  lower_leg_l: 'Knee / leg',
  lower_leg_r: 'Knee / leg',
  shin_muscles_l: 'Knee / leg',
  shin_muscles_r: 'Knee / leg',
  calf_l: 'Knee / leg',
  calf_r: 'Knee / leg',
  arteries_leg_l: 'Knee / leg',
  arteries_leg_r: 'Knee / leg',
  veins_leg_l: 'Knee / leg',
  veins_leg_r: 'Knee / leg',
  // Hip / foot
  pelvis: 'Hip / foot',
  hip_l: 'Hip / foot',
  hip_r: 'Hip / foot',
  gluteal_l: 'Hip / foot',
  gluteal_r: 'Hip / foot',
  iliopsoas_l: 'Hip / foot',
  iliopsoas_r: 'Hip / foot',
  ankle_l: 'Hip / foot',
  ankle_r: 'Hip / foot',
  foot_l: 'Hip / foot',
  foot_r: 'Hip / foot',
  foot_muscles_l: 'Hip / foot',
  foot_muscles_r: 'Hip / foot',
  // Skin / hair
  skin: 'Skin / hair',
};

export function bodyAreaForStructure(key: string): string | null {
  return EXACT_MAP[key] || null;
}

export function isStructureInArea(key: string, tag: string): boolean {
  return EXACT_MAP[key] === tag;
}

export function keysForBodyArea(tag: string): string[] {
  return Object.entries(EXACT_MAP)
    .filter(([, mappedTag]) => mappedTag === tag)
    .map(([key]) => key);
}

export function humanizeStructureKey(key: string): string {
  return key
    .replace(/_l$/, ' (L)')
    .replace(/_r$/, ' (R)')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

export type CameraPreset = 'front' | 'back' | 'head' | 'reset';

export const CAMERA_PRESETS: Record<
  CameraPreset,
  { position: [number, number, number]; target: [number, number, number] }
> = {
  front: { position: [0, 0.9, 3.05], target: [0, 0.85, 0] },
  back: { position: [0, 0.9, -3.05], target: [0, 0.85, 0] },
  head: { position: [0, 1.58, 0.62], target: [0, 1.55, 0] },
  reset: { position: [0, 0.9, 3.05], target: [0, 0.85, 0] },
};

export function presetForBodyArea(tag: string): CameraPreset | null {
  if (
    tag === 'Head / face' ||
    tag === 'Eyes' ||
    tag === 'Ear / nose / throat' ||
    tag === 'Teeth / mouth'
  ) {
    return 'head';
  }
  if (tag === 'Back / neck') return 'back';
  return null;
}
