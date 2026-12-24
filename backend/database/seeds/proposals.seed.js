/**
 * Demo proposals (resolved to real dates at insert time).
 */
// stage_updated_at is when the case last moved stage (or was submitted, if it
// hasn't moved yet). Seeds are defined as "days ago" rather than fixed
// calendar dates, and resolved to real dates at insert time - so the demo
// always shows a realistic, believable mix of on-track and at-risk cases
// no matter what day it's actually run on.
function daysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// Real Uttar Pradesh land-acquisition projects (SIH26016 pilot-state data),
// sourced from public UPEIDA/Railway Ministry/news reporting as of the
// project's build date. Project names, districts, total hectares, and key
// dates/percentages are as publicly reported; per-project compensation
// (Cr) and family counts are reasonable estimates derived from those
// public figures where an exact number wasn't published (Jewar Airport's
// family counts and Phase 2/3 compensation ARE the exact reported
// figures). One entry (p12) is explicitly a fictional illustrative case,
// kept only to demonstrate the PPP consent-gating feature live, since no
// currently-public UP acquisition in this dataset is PPP/private-company
// led. See README.md for the source list.
const SEED_RAW = [
  {id:'p1', title:'Ganga Expressway \u2014 Meerut Package', purpose:'Highway', state:'Uttar Pradesh', district:'Meerut', lat:28.985,lng:77.706, area:1043, families:890, comp:1512, stage:5, submittedDaysAgo:2090, stageDaysAgo:143},
  {id:'p2', title:'Ganga Expressway \u2014 Prayagraj Package', purpose:'Highway', state:'Uttar Pradesh', district:'Prayagraj', lat:25.436,lng:81.846, area:600, families:510, comp:870, stage:4, submittedDaysAgo:1600, stageDaysAgo:200},
  {id:'p3', title:'Gorakhpur Link Expressway', purpose:'Highway', state:'Uttar Pradesh', district:'Gorakhpur', lat:26.761,lng:83.373, area:1009, families:860, comp:1463, stage:5, submittedDaysAgo:1800, stageDaysAgo:456},
  {id:'p4', title:'Aligarh\u2013Palwal Link Expressway', purpose:'Highway', state:'Uttar Pradesh', district:'Aligarh', lat:27.897,lng:78.088, area:228, families:195, comp:456, stage:1, submittedDaysAgo:600, stageDaysAgo:570},
  {id:'p5', title:'Khalilabad\u2013Bahraich Rail Line Doubling', purpose:'Railway', state:'Uttar Pradesh', district:'Gonda', lat:27.133,lng:81.967, area:130, families:110, comp:160, stage:3, submittedDaysAgo:1600, stageDaysAgo:300},
  {id:'p6', title:'Noida International Airport \u2014 Phase 1', purpose:'Urban Development', state:'Uttar Pradesh', district:'Gautam Buddha Nagar', lat:28.120,lng:77.566, area:1239, families:3003, comp:384, stage:5, submittedDaysAgo:2000, stageDaysAgo:600},
  {id:'p7', title:'Noida International Airport \u2014 Phase 2 & 3 Expansion', purpose:'Urban Development', state:'Uttar Pradesh', district:'Gautam Buddha Nagar', lat:28.132,lng:77.548, area:1858, families:15000, comp:869, stage:1, submittedDaysAgo:700, stageDaysAgo:326},
  {id:'p8', title:'UP Defence Industrial Corridor \u2014 Jhansi Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Jhansi', lat:25.448,lng:78.569, area:617, families:525, comp:185, stage:5, submittedDaysAgo:1900, stageDaysAgo:400},
  {id:'p9', title:'UP Defence Industrial Corridor \u2014 Aligarh Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Aligarh', lat:27.881,lng:78.055, area:263, families:225, comp:130, stage:5, submittedDaysAgo:2000, stageDaysAgo:500},
  {id:'p10', title:'UP Defence Industrial Corridor \u2014 Agra Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Agra', lat:27.177,lng:78.008, area:120, families:100, comp:48, stage:1, submittedDaysAgo:1000, stageDaysAgo:550},
  {id:'p11', title:'Saryu Nahar Pariyojana \u2014 Gorakhpur Section', purpose:'Irrigation', state:'Uttar Pradesh', district:'Gorakhpur', lat:26.700,lng:83.400, area:800, families:680, comp:294, stage:5, submittedDaysAgo:2500, stageDaysAgo:1700, siaStatus:'Completed'},
  {id:'p12', title:'[Illustrative] PPP Logistics Park \u2014 Lucknow IMLC Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Lucknow', lat:26.847,lng:80.946, area:45, families:60, comp:95, stage:1, submittedDaysAgo:90, stageDaysAgo:60, acquisitionType:'PPP', consentPercentage:55},
  {id:'p13', title:'Samruddhi Mahamarg \u2014 Nagpur Section', purpose:'Highway', state:'Maharashtra', district:'Nagpur', lat:21.146,lng:79.088, area:187, families:160, comp:100, stage:5, submittedDaysAgo:2900, stageDaysAgo:1200},
  {id:'p14', title:'Samruddhi Mahamarg \u2014 Thane Section', purpose:'Highway', state:'Maharashtra', district:'Thane', lat:19.218,lng:72.978, area:1119, families:950, comp:598, stage:5, submittedDaysAgo:2900, stageDaysAgo:1200},
  {id:'p15', title:'Samruddhi Mahamarg \u2014 Jalna Section', purpose:'Highway', state:'Maharashtra', district:'Jalna', lat:19.841,lng:75.886, area:350, families:300, comp:187, stage:1, submittedDaysAgo:2900, stageDaysAgo:2600},
  {id:'p16', title:'Chennai\u2013Salem Expressway \u2014 Tiruvannamalai Package', purpose:'Highway', state:'Tamil Nadu', district:'Tiruvannamalai', lat:12.225,lng:79.075, area:837, families:853, comp:2729, stage:1, submittedDaysAgo:2800, stageDaysAgo:2700},
  {id:'p17', title:'Pavagada Solar Park', purpose:'Renewable Energy', state:'Karnataka', district:'Tumkur', lat:14.106,lng:77.280, area:5140, families:1650, comp:410, stage:5, submittedDaysAgo:3800, stageDaysAgo:2500},
  {id:'p18', title:'Bhadla Solar Park', purpose:'Renewable Energy', state:'Rajasthan', district:'Jodhpur', lat:27.543,lng:71.928, area:5600, families:280, comp:340, stage:5, submittedDaysAgo:3300, stageDaysAgo:1800},
  {id:'p19', title:'Khavda Renewable Energy Park', purpose:'Renewable Energy', state:'Gujarat', district:'Kutch', lat:24.117,lng:69.350, area:72600, families:1200, comp:2100, stage:3, submittedDaysAgo:2100, stageDaysAgo:500},
  {id:'p20', title:'Charanka Solar Park', purpose:'Renewable Energy', state:'Gujarat', district:'Patan', lat:23.907,lng:71.197, area:2000, families:340, comp:145, stage:5, submittedDaysAgo:5500, stageDaysAgo:4800},
];

// Resolved fresh every time the server starts / data is reset, so "at risk"
// always reflects a sensible spread relative to the current date.
function buildSeed() {
  return SEED_RAW.map(p => ({
    ...p,
    date: daysAgo(p.submittedDaysAgo),
    stageUpdatedAt: daysAgo(p.stageDaysAgo),
  }));
}

module.exports = { SEED_RAW, buildSeed, daysAgo };
