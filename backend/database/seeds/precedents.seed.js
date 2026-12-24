/**
 * Starter precedent library.
 */
// A small rule-based precedent library (not ML): past dispute situations
// and how they were resolved, tagged so a new case's purpose or objection
// text can be matched against them by simple keyword overlap. Institutional
// memory an officer can search and cite, without a training pipeline.
const PRECEDENT_SEED = [
  { title: 'Market value dispute settled via updated circle rate', tags: 'compensation, market value, valuation, highway',
    situation: 'Landowners along a highway-widening corridor rejected the assessed compensation, arguing the circle rate used predated a nearby commercial rezoning.',
    resolution: 'District SDM commissioned a fresh valuation citing the rezoning; revised award increased compensation by 22%, and objectors withdrew their claims.' },
  { title: 'Boundary/survey discrepancy resolved with joint re-survey', tags: 'survey, boundary, title, gis, geo-tagging',
    situation: 'Two adjacent khasra numbers were geo-tagged with overlapping boundaries, causing two families to both claim the same compensation award.',
    resolution: 'A joint physical re-survey with both parties and the revenue inspector present corrected the GIS record; awards were split per the corrected boundary.' },
  { title: 'PPP project stalled by consent withdrawal', tags: 'consent, ppp, withdrawal, industrial corridor',
    situation: 'A PPP industrial-corridor project had crossed the 70% consent threshold, but several landowners later withdrew consent citing inadequate consultation.',
    resolution: 'A fresh round of gram sabha consultations was held; the project proceeded once re-affirmed consent again cleared the statutory threshold.' },
  { title: 'Possession delayed by pending civil litigation', tags: 'possession, litigation, delay, court, railway',
    situation: 'A railway line case was ready for possession, but a civil suit over inheritance rights to one parcel froze the entire award.',
    resolution: 'Compensation for the disputed parcel was deposited with the court (Section 31(2), LARR Act) and possession proceeded for all undisputed parcels.' },
  { title: 'SIA objection over livelihood impact upheld', tags: 'sia, livelihood, social impact, irrigation',
    situation: 'An irrigation-canal SIA was challenged by landless agricultural laborers who were not counted as "affected families" despite losing their livelihood.',
    resolution: 'The Expert Group revised the SIA to include livelihood-dependent (not just land-owning) families, adding them to the R&R package.' },
  { title: 'Forest-rights conflict required FRA clearance first', tags: 'tribal, forest rights, fra, industrial corridor, consent',
    situation: 'An industrial-corridor project overlapped a Scheduled Area; work began before Forest Rights Act (FRA) claims in the area were settled.',
    resolution: 'Work was paused pending Gram Sabha consent under FRA Section 4(5); the project resumed only after FRA titles were settled or excluded from the footprint.' },
  { title: 'Competing ownership claims resolved via succession certificate', tags: 'title, ownership, succession, inheritance, compensation',
    situation: 'Multiple heirs of a deceased landowner each claimed the full compensation award for an urban-development parcel, with no updated revenue record.',
    resolution: 'Compensation was held in a revenue deposit until a succession certificate was produced; the award was then apportioned per the certificate.' },
];

module.exports = { PRECEDENT_SEED };
