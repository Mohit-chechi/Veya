export interface AreaMeta {
  tag: string;
  slug: string;
  view: 'front' | 'back' | 'both' | 'list';
  cx?: number;
  cy?: number;
  note: string;
  suggestedSpecialties: string[];
}

export function slugForTag(tag: string): string {
  return tag.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Deliberate educational intake groupings mapped to Veya's 13 clinic bodyAreas tags.
// Not anatomical diagnoses or organ locations.
export const AREA_META: AreaMeta[] = [
  {
    tag: 'Head / face',
    slug: 'head-face',
    view: 'front',
    cx: 120,
    cy: 34,
    note: 'General intake grouping for head or facial concerns you want to discuss with a clinician.',
    suggestedSpecialties: ['Neurology', 'Family medicine', 'Internal medicine'],
  },
  {
    tag: 'Eyes',
    slug: 'eyes',
    view: 'front',
    cx: 102,
    cy: 52,
    note: 'General intake grouping for eye-related concerns. Ask reception if a specialist referral is needed.',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
  {
    tag: 'Ear / nose / throat',
    slug: 'ear-nose-throat',
    view: 'front',
    cx: 146,
    cy: 56,
    note: 'Intake grouping for ear, nose, sinus, or throat topics you would like evaluated in person.',
    suggestedSpecialties: ['ENT', 'Family medicine'],
  },
  {
    tag: 'Teeth / mouth',
    slug: 'teeth-mouth',
    view: 'front',
    cx: 120,
    cy: 74,
    note: 'Intake grouping for mouth or dental topics. Check with reception for dental availability.',
    suggestedSpecialties: ['ENT', 'Family medicine'],
  },
  {
    tag: 'Chest',
    slug: 'chest',
    view: 'front',
    cx: 120,
    cy: 128,
    note: 'Intake grouping only. For sudden chest pain or breathing difficulty, call 112 immediately instead of booking.',
    suggestedSpecialties: ['Cardiology', 'Internal medicine', 'Family medicine'],
  },
  {
    tag: 'Abdomen',
    slug: 'abdomen',
    view: 'front',
    cx: 120,
    cy: 184,
    note: 'Intake grouping for digestive or abdominal concerns you plan to share with your doctor.',
    suggestedSpecialties: ['Internal medicine', 'Gynaecology', 'Family medicine'],
  },
  {
    tag: 'Back / neck',
    slug: 'back-neck',
    view: 'back',
    cx: 120,
    cy: 136,
    note: 'Intake grouping for upper, mid, lower back, or neck discomfort and mobility questions.',
    suggestedSpecialties: ['Orthopaedics', 'Physiotherapy', 'Neurology'],
  },
  {
    tag: 'Shoulder / arm / hand',
    slug: 'shoulder-arm-hand',
    view: 'both',
    cx: 74,
    cy: 136,
    note: 'Intake grouping for shoulder, arm, elbow, wrist, or hand concerns — side details stay editable.',
    suggestedSpecialties: ['Orthopaedics', 'Physiotherapy', 'Family medicine'],
  },
  {
    tag: 'Knee / leg',
    slug: 'knee-leg',
    view: 'both',
    cx: 100,
    cy: 292,
    note: 'Intake grouping for knee, thigh, or lower-leg concerns — record left or right side during booking.',
    suggestedSpecialties: ['Orthopaedics', 'Physiotherapy', 'Family medicine'],
  },
  {
    tag: 'Hip / foot',
    slug: 'hip-foot',
    view: 'both',
    cx: 140,
    cy: 230,
    note: 'Intake grouping for hip, ankle, or foot movement and comfort topics.',
    suggestedSpecialties: ['Orthopaedics', 'Physiotherapy', 'Family medicine'],
  },
  {
    tag: 'Skin / hair',
    slug: 'skin-hair',
    view: 'list',
    note: 'Non-localized intake grouping for skin, rash, or hair topics across any area.',
    suggestedSpecialties: ['Dermatology', 'Family medicine'],
  },
  {
    tag: 'General / multiple areas',
    slug: 'general-multiple-areas',
    view: 'list',
    note: 'Choose this when a concern spans multiple regions or feels general (such as fatigue or fever).',
    suggestedSpecialties: ['Family medicine', 'Internal medicine', 'Pediatrics'],
  },
  {
    tag: 'Unsure',
    slug: 'unsure',
    view: 'list',
    note: 'Choose this anytime you prefer not to tag an area or want help deciding during your consultation.',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
];

export function metaForTag(tag: string): AreaMeta {
  return (
    AREA_META.find(m => m.tag === tag) || {
      tag,
      slug: slugForTag(tag),
      view: 'list',
      note: 'Patient-reported intake grouping configured by the clinic.',
      suggestedSpecialties: ['Family medicine'],
    }
  );
}

export function tagForSlug(slug: string, allowedTags?: string[]): AreaMeta | undefined {
  const normalized = slug.toLowerCase();
  const match = AREA_META.find(m => m.slug === normalized);
  if (match && (!allowedTags || allowedTags.includes(match.tag))) return match;
  if (allowedTags) {
    const custom = allowedTags.find(t => slugForTag(t) === normalized);
    if (custom) return metaForTag(custom);
  }
  return undefined;
}
