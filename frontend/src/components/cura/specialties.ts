export interface SpecialtyInfo {
  image?: string;
  summary: string;
  overview: string;
  items: string[];
  bookingItems: string[];
}

export const SPECIALTY_CONFIG: Record<string, SpecialtyInfo> = {
  'family medicine': {
    image: '/images/service-family.jpg',
    summary: 'First-visit consultations, everyday health questions, and ongoing family primary care.',
    overview: 'Primary outpatient care for first visits, general health questions, and ongoing family consultations.',
    items: ['New general consultations', 'Preventive health check-ins', 'Ongoing follow-up visits'],
    bookingItems: ['General consultations', 'Preventive care visits', 'Ongoing health follow-ups'],
  },
  orthopaedics: {
    image: '/images/service-ortho.jpg',
    summary: 'Bone, joint, knee, shoulder, and movement consultations with clear next steps.',
    overview: 'Outpatient consultations focused on bones, joints, movement, and musculoskeletal concerns.',
    items: ['Knee and shoulder consultations', 'Back, neck, and joint concerns', 'Post-visit movement follow-ups'],
    bookingItems: ['Bone and joint concerns', 'Knee or shoulder consultations', 'Mobility and movement concerns'],
  },
  'internal medicine': {
    image: '/images/service-medicine.jpg',
    summary: 'Adult consultations, ongoing condition reviews, and structured follow-up visits.',
    overview: 'Adult outpatient consultations covering everyday illness, chronic condition reviews, and follow-ups.',
    items: ['Adult first consultations', 'Long-term condition reviews', 'Structured follow-up appointments'],
    bookingItems: ['Adult general consultations', 'Long-term condition reviews', 'Adult health follow-ups'],
  },
  cardiology: {
    summary: 'Heart and circulation outpatient consultations (demo department listing).',
    overview: 'Heart and circulation outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['General cardiac consultations', 'Blood pressure & heart review follow-ups', 'Pre-visit discussion planning'],
    bookingItems: ['Heart & circulation consultations (demo)', 'Follow-up heart health reviews (demo)'],
  },
  dermatology: {
    summary: 'Skin, scalp, and hair outpatient consultations (demo department listing).',
    overview: 'Skin, scalp, and hair outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['General skin & rash consultations', 'Hair & scalp concerns', 'Follow-up skin reviews'],
    bookingItems: ['Skin & rash consultations (demo)', 'Hair & scalp consultations (demo)'],
  },
  neurology: {
    summary: 'Headache, spine, and nerve outpatient consultations (demo department listing).',
    overview: 'Brain, spine, and nerve outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['Headache & nerve consultations', 'Balance or dizziness reviews', 'Neurological follow-ups'],
    bookingItems: ['Headache & nerve consultations (demo)', 'Neurological follow-ups (demo)'],
  },
  pediatrics: {
    summary: 'Child and adolescent outpatient consultations (demo department listing).',
    overview: 'Child and adolescent outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['General child check-ins', 'Growth & routine care visits', 'Parent consultation follow-ups'],
    bookingItems: ['Child outpatient check-ins (demo)', 'Parent consultation follow-ups (demo)'],
  },
  gynaecology: {
    summary: 'Women’s health outpatient consultations (demo department listing).',
    overview: 'Women’s health outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['Routine women’s health visits', 'Consultation & advice sessions', 'Ongoing follow-up visits'],
    bookingItems: ['Women’s health consultations (demo)', 'Ongoing follow-up visits (demo)'],
  },
  ent: {
    summary: 'Ear, nose, sinus, and throat outpatient consultations (demo department listing).',
    overview: 'Ear, nose, sinus, and throat outpatient consultations (demo department listing for scheduling walkthroughs).',
    items: ['Ear & sinus consultations', 'Throat & voice check-ins', 'ENT follow-up visits'],
    bookingItems: ['Ear & sinus consultations (demo)', 'Throat & voice check-ins (demo)'],
  },
  physiotherapy: {
    summary: 'Mobility, posture, and rehabilitation sessions (demo department listing).',
    overview: 'Movement, posture, and rehabilitation sessions (demo department listing for scheduling walkthroughs).',
    items: ['Mobility & posture assessments', 'Joint recovery sessions', 'Guided follow-up plans'],
    bookingItems: ['Mobility & posture assessments (demo)', 'Guided recovery follow-ups (demo)'],
  },
};

export function specialtyInfoFor(specialty: string): SpecialtyInfo | undefined {
  return SPECIALTY_CONFIG[specialty.toLowerCase()];
}
