// Reserve unique, unchanged blocks before considering structural matches.
// An ambiguous edit must stay visible for review, never overwrite a neighbour.
export function align(base, remote, field) {
  const text = field === "fields";
  const labels = text ? "labels" : "attrLabels",
    keys = text ? "keys" : "attrKeys";
  const before = base[field] || [],
    after = remote[field] || [];
  const match = before.map(() => -1),
    used = new Set();
  function pass(identity) {
    function groups(doc, values, skip) {
      const result = new Map();
      values.forEach((value, i) => {
        if (skip(i)) return;
        const key = identity(doc, i, value);
        if (key) result.set(key, result.has(key) ? -1 : i);
      });
      return result;
    }
    const a = groups(base, before, (i) => match[i] !== -1),
      b = groups(remote, after, (i) => used.has(i));
    for (const [key, i] of a) {
      const j = b.get(key);
      if (i >= 0 && j >= 0) {
        match[i] = j;
        used.add(j);
      }
    }
  }
  const label = (doc, i) => doc[labels]?.[i] || "";
  const structure = (doc, i) => doc[keys]?.[i]?.replace(/-\d+$/, "");
  if (base.source === remote.source) {
    pass((doc, i) => doc[keys]?.[i] || label(doc, i) + ":" + i);
  }
  pass((doc, i, v) => v && JSON.stringify([label(doc, i), v]));
  pass((doc, i) => structure(doc, i));
  return match;
}
