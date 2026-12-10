export const stages = [
  "collect",
  "group",
  "vote",
  "discuss",
  "actions",
  "summary",
] as const;
export type Stage = (typeof stages)[number];
export function reviewStage(current: Stage, requested?: string): Stage {
  return stages.includes(requested as Stage) &&
    stages.indexOf(requested as Stage) <= stages.indexOf(current)
    ? (requested as Stage)
    : current;
}

const moderatedStages: readonly Stage[] = [
  "collect",
  "group",
  "vote",
  "discuss",
];

/** Whether the facilitator may hide or show notes at this stage (#21). Records are final after Discuss. */
export function canModerateNotes(stage: Stage): boolean {
  return moderatedStages.includes(stage);
}
