// Pip, a small round friend. One drawing whose eyes, mouth and arms change with the mood.
const EYES = {
  open: '<g class="look"><ellipse cx="46" cy="60" rx="6" ry="7.5"/><ellipse cx="74" cy="60" rx="6" ry="7.5"/><circle cx="48" cy="57" r="2.2" fill="#fff"/><circle cx="76" cy="57" r="2.2" fill="#fff"/></g>',
  glad: '<path d="M39 62q7-10 14 0M67 62q7-10 14 0" class="stroke"/>',
  shut: '<path d="M39 59q7 7 14 0M67 59q7 7 14 0" class="stroke"/>',
  set: '<g class="look"><ellipse cx="46" cy="61" rx="6" ry="6"/><ellipse cx="74" cy="61" rx="6" ry="6"/><circle cx="48" cy="59" r="2" fill="#fff"/><circle cx="76" cy="59" r="2" fill="#fff"/></g><path d="M38 51l13 3M82 51l-13 3" class="stroke"/>',
};
const MOUTH = { smile: '<path d="M52 72q8 8 16 0" class="stroke"/>', wide: '<path d="M50 70h20q-1 13-10 13t-10-13Z"/><path d="M55 79q5-4 10 0-2 4-5 4t-5-4Z" fill="#ff8a9b"/>', small: '<ellipse cx="60" cy="74" rx="3.5" ry="4"/>', flat: '<path d="M55 74h10" class="stroke"/>' };
const MOOD = {
  happy: ["open", "smile", '<path d="M19 74q-9 4-11 12M101 74q9 4 11 12" class="arm"/>'],
  think: ["open", "small", '<path d="M19 74q-9 4-11 12M100 82q4 8-20 4" class="arm"/>'],
  focus: ["set", "flat", '<path d="M19 78q-5 6 4 11M101 78q5 6-4 11" class="arm"/>'],
  cheer: ["glad", "wide", '<path d="M19 66q-10-6-11-20M101 66q10-6 11-20" class="arm"/>'],
  sleep: ["shut", "small", '<path d="M19 80q-6 5-6 11M101 80q6 5 6 11" class="arm"/>'],
};
export const pip = (mood) => {
  const [eyes, mouth, arms] = MOOD[mood] ?? MOOD.happy;
  return `<svg class="pip" data-mood="${mood}" viewBox="0 0 120 120" role="img" aria-label="Pip"><defs><linearGradient id="pb" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="var(--pip1)"/><stop offset="1" stop-color="var(--pip2)"/></linearGradient><radialGradient id="ps" cx=".32" cy=".18" r=".55"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="60" cy="111" rx="31" ry="4.5" fill="#000" opacity=".2"/><g class="all">${arms}<path d="M47 100v7M73 100v7" class="arm"/><path d="M60 24q-3-9 3-15" class="stem"/><path d="M62 10q12-8 17 1-8 7-17-1Z" fill="#59d68c"/>
<path d="M60 22c28 0 43 17 43 42S88 104 60 104 17 89 17 64s15-42 43-42Z" fill="url(#pb)"/><path d="M60 22c28 0 43 17 43 42S88 104 60 104 17 89 17 64s15-42 43-42Z" fill="url(#ps)"/>
<ellipse cx="34" cy="73" rx="6" ry="4" fill="#ff7f96" opacity=".6"/><ellipse cx="86" cy="73" rx="6" ry="4" fill="#ff7f96" opacity=".6"/><g class="eyes" fill="#1d1a33">${EYES[eyes]}</g><g fill="#1d1a33">${MOUTH[mouth]}</g></g>${mood === "sleep" ? '<g class="zz" fill="currentColor"><text x="92" y="30" font-size="16">z</text><text x="104" y="17" font-size="11">z</text></g>' : ""}</svg>`;
};
