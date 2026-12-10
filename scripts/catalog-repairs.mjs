export function catalogChecklistStats(set, details, previous) {
  const hasChecklist = details ? details.count > 0 : previous?.hasChecklist;
  const count = details?.count ?? previous?.cardCount?.total;
  if (!hasChecklist || count === undefined || count === set.cardCount?.total) return {hasChecklist};
  return {
    hasChecklist,
    listedCardTotal: set.cardCount?.total,
    cardCount: {...set.cardCount, total: count},
  };
}

export function matchingSourceSummary(set) {
  const {hasChecklist: _hasChecklist, coverPreview: _coverPreview, listedCardTotal, ...summary} = set;
  if (listedCardTotal !== undefined) summary.cardCount = {...summary.cardCount, total: listedCardTotal};
  return JSON.stringify(summary);
}
