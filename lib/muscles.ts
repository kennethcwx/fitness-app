// Maps Garmin exercise categories (and some sub-categories) to muscle groups
// for the muscle freshness view. Garmin reports weights in grams.

export const MUSCLE_GROUPS = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core',
] as const
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

const BY_SUBCATEGORY: Record<string, MuscleGroup[]> = {
  LAT_PULLDOWN: ['back', 'biceps'],
  SEATED_CABLE_ROW: ['back', 'biceps'],
  TRICEPS_PRESSDOWN: ['triceps'],
  CABLE_CROSSOVER: ['chest'],
  UPRIGHT_ROW: ['shoulders'],
  STRAIGHT_LEG_DEADLIFT: ['hamstrings', 'glutes'],
  ROMANIAN_DEADLIFT: ['hamstrings', 'glutes'],
  BARBELL_DEADLIFT: ['hamstrings', 'glutes', 'back'],
}

const BY_CATEGORY: Record<string, MuscleGroup[]> = {
  BENCH_PRESS: ['chest', 'triceps', 'shoulders'],
  PUSH_UP: ['chest', 'triceps'],
  FLYE: ['chest'],
  CHEST_PRESS: ['chest', 'triceps'],
  ROW: ['back', 'biceps'],
  PULL_UP: ['back', 'biceps'],
  CHIN_UP: ['back', 'biceps'],
  SHRUG: ['back'],
  SHOULDER_PRESS: ['shoulders', 'triceps'],
  LATERAL_RAISE: ['shoulders'],
  CURL: ['biceps'],
  TRICEPS_EXTENSION: ['triceps'],
  SQUAT: ['quads', 'glutes'],
  LUNGE: ['quads', 'glutes'],
  LEG_PRESS: ['quads', 'glutes'],
  LEG_CURL: ['hamstrings'],
  DEADLIFT: ['hamstrings', 'glutes', 'back'],
  HIP_RAISE: ['glutes'],
  HIP_STABILITY: ['glutes'],
  CALF_RAISE: ['calves'],
  CRUNCH: ['core'],
  PLANK: ['core'],
  SIT_UP: ['core'],
  CORE: ['core'],
}

export function musclesFor(category: string | null, subCategory: string | null): MuscleGroup[] {
  if (subCategory && BY_SUBCATEGORY[subCategory]) return BY_SUBCATEGORY[subCategory]
  if (category && BY_CATEGORY[category]) return BY_CATEGORY[category]
  return []
}

export function prettyExercise(category: string | null, subCategory: string | null): string {
  const raw = subCategory || category || 'Unknown'
  return raw.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

// Exercises you can pick when naming Garmin's "Unknown" sets in the app.
export type ExerciseOption = { key: string; name: string; muscles: MuscleGroup[] }
export const EXERCISE_OPTIONS: ExerciseOption[] = [
  ...Object.entries(BY_SUBCATEGORY).map(([k, m]) => ({ key: k, name: prettyExercise(null, k), muscles: m })),
  ...Object.entries(BY_CATEGORY)
    .filter(([k]) => !['HIP_STABILITY', 'CORE'].includes(k))
    .map(([k, m]) => ({ key: k, name: prettyExercise(k, null), muscles: m })),
].sort((a, b) => a.name.localeCompare(b.name))

export function exerciseByKey(key: string): ExerciseOption | undefined {
  return EXERCISE_OPTIONS.find((e) => e.key === key)
}
