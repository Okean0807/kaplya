/** Plain controls the droplet accepts. The runner fills this from the parameter registry. */
export type LabPopulation = { preset: string; count: number };

export type LabControls = {
  temperatureC?: number;
  humidity?: number | null;
  evaporate?: boolean;
  evapBoost?: number;
  light?: number;
  orbit?: boolean;
  mutation?: number;
  volumeUl?: number;
  salt?: number;
  organic?: number;
  mineral?: number;
  nitrogen?: number;
  phosphorus?: number;
  /** Starting mean of EPS (slime), Phase 11. */
  eps?: number;
  oxygen?: number;
  co2?: number;
  contactAngleDeg?: number;
  substrate?: string;
  airflow?: number;
  incline?: number;
  phageCount?: number;
  /** Phase 21A: viruses of complex cells. */
  envelopedCount?: number;
  giantCount?: number;
  populations?: LabPopulation[];
  isolate?: boolean;
  birthCap?: number;
  /** False during a run: do not reset the ledgers or the event log. */
  book?: boolean;
};
