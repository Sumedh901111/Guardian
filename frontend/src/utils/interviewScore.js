// API fields are canonical; the frontend displays persisted values without recalculating them.
export function getDisplayedOverallScore(report) {
  return report?.overallScore ?? 0;
}

export function getDisplayedQuestionScore(question) {
  return question?.feedback?.score ?? 0;
}
