/**
 * Localised column/value labels for CSV exports (en / hi / pa).
 */
// Builds a CSV string (CRLF line endings, RFC 4180-style quoting) from an
// array of row objects and a [{key, label}] column spec, for the MIS
// export endpoints. No external CSV library - this is a small, well-known
// format and keeping it dependency-free matches the rest of this file.
// Small server-side i18n subset, just for CSV export headers/values -
// mirrors the client's I18N dictionary keys (stage.*, purpose.*, csv.*)
// exactly, so a downloaded report matches whatever language the user had
// selected when they clicked "Download CSV".
const CSV_I18N = {
  en: {
    "stage.0": "Proposal Submitted",
    "stage.1": "District/State Review",
    "stage.2": "Central Approval",
    "stage.3": "GIS Geo-Tagging",
    "stage.4": "Compensation & R&R",
    "stage.5": "Possession",
    "purpose.Highway": "Highway",
    "purpose.Railway": "Railway",
    "purpose.Irrigation": "Irrigation",
    "purpose.Industrial Corridor": "Industrial Corridor",
    "purpose.Renewable Energy": "Renewable Energy",
    "purpose.Urban Development": "Urban Development",
    "csv.id": "ID",
    "csv.title": "Title",
    "csv.purpose": "Purpose",
    "csv.state": "State",
    "csv.district": "District",
    "csv.area": "Area (ha)",
    "csv.families": "Families Affected",
    "csv.comp": "Compensation (Cr)",
    "csv.stage": "Current Stage",
    "csv.submitted": "Submitted",
    "csv.daysInStage": "Days in Stage",
    "csv.atRisk": "At Risk",
    "csv.yes": "Yes",
    "csv.no": "No",
  },
  hi: {
    "stage.0": "\u092a\u094d\u0930\u0938\u094d\u0924\u093e\u0935 \u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924",
    "stage.1": "\u091c\u093c\u093f\u0932\u093e/\u0930\u093e\u091c\u094d\u092f \u0938\u092e\u0940\u0915\u094d\u0937\u093e",
    "stage.2": "\u0915\u0947\u0902\u0926\u094d\u0930\u0940\u092f \u0938\u094d\u0935\u0940\u0915\u0943\u0924\u093f",
    "stage.3": "GIS \u092d\u0942-\u091f\u0948\u0917\u093f\u0902\u0917",
    "stage.4": "\u092e\u0941\u0906\u0935\u091c\u093c\u093e \u0914\u0930 \u092a\u0941\u0928\u0930\u094d\u0935\u093e\u0938",
    "stage.5": "\u0915\u092c\u094d\u091c\u093c\u093e",
    "purpose.Highway": "\u0930\u093e\u091c\u092e\u093e\u0930\u094d\u0917",
    "purpose.Railway": "\u0930\u0947\u0932\u0935\u0947",
    "purpose.Irrigation": "\u0938\u093f\u0902\u091a\u093e\u0908",
    "purpose.Industrial Corridor": "\u0914\u0926\u094d\u092f\u094b\u0917\u093f\u0915 \u0917\u0932\u093f\u092f\u093e\u0930\u093e",
    "purpose.Renewable Energy": "\u0905\u0915\u094d\u0937\u092f \u090a\u0930\u094d\u091c\u093e",
    "purpose.Urban Development": "\u0936\u0939\u0930\u0940 \u0935\u093f\u0915\u093e\u0938",
    "csv.id": "\u0906\u0908\u0921\u0940",
    "csv.title": "\u0936\u0940\u0930\u094d\u0937\u0915",
    "csv.purpose": "\u0909\u0926\u094d\u0926\u0947\u0936\u094d\u092f",
    "csv.state": "\u0930\u093e\u091c\u094d\u092f",
    "csv.district": "\u091c\u093c\u093f\u0932\u093e",
    "csv.area": "\u0915\u094d\u0937\u0947\u0924\u094d\u0930 (\u0939\u0947\u0915\u094d\u091f\u0947\u092f\u0930)",
    "csv.families": "\u092a\u094d\u0930\u092d\u093e\u0935\u093f\u0924 \u092a\u0930\u093f\u0935\u093e\u0930",
    "csv.comp": "\u092e\u0941\u0906\u0935\u091c\u093c\u093e (\u0915\u0930\u094b\u0921\u093c)",
    "csv.stage": "\u0935\u0930\u094d\u0924\u092e\u093e\u0928 \u091a\u0930\u0923",
    "csv.submitted": "\u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924 \u0924\u093f\u0925\u093f",
    "csv.daysInStage": "\u091a\u0930\u0923 \u092e\u0947\u0902 \u0926\u093f\u0928",
    "csv.atRisk": "\u091c\u094b\u0916\u093f\u092e \u092e\u0947\u0902",
    "csv.yes": "\u0939\u093e\u0902",
    "csv.no": "\u0928\u0939\u0940\u0902",
  },
  pa: {
    "stage.0": "\u0a2a\u0a4d\u0a30\u0a38\u0a24\u0a3e\u0a35 \u0a2a\u0a47\u0a38\u0a3c \u0a15\u0a40\u0a24\u0a3e",
    "stage.1": "\u0a1c\u0a3c\u0a3f\u0a32\u0a4d\u0a39\u0a3e/\u0a30\u0a3e\u0a1c \u0a38\u0a2e\u0a40\u0a16\u0a3f\u0a06",
    "stage.2": "\u0a15\u0a47\u0a02\u0a26\u0a30\u0a40 \u0a2e\u0a28\u0a1c\u0a3c\u0a42\u0a30\u0a40",
    "stage.3": "GIS \u0a2d\u0a42-\u0a1f\u0a48\u0a17\u0a3f\u0a70\u0a17",
    "stage.4": "\u0a2e\u0a41\u0a06\u0a35\u0a1c\u0a3c\u0a3e \u0a05\u0a24\u0a47 \u0a2e\u0a41\u0a5c-\u0a35\u0a38\u0a47\u0a2c\u0a3e",
    "stage.5": "\u0a15\u0a2c\u0a1c\u0a3c\u0a3e",
    "purpose.Highway": "\u0a39\u0a3e\u0a08\u0a35\u0a47",
    "purpose.Railway": "\u0a30\u0a47\u0a32\u0a35\u0a47",
    "purpose.Irrigation": "\u0a38\u0a3f\u0a70\u0a1a\u0a3e\u0a08",
    "purpose.Industrial Corridor": "\u0a09\u0a26\u0a2f\u0a4b\u0a17\u0a3f\u0a15 \u0a17\u0a32\u0a3f\u0a06\u0a30\u0a3e",
    "purpose.Renewable Energy": "\u0a28\u0a35\u0a3f\u0a06\u0a09\u0a23\u0a2f\u0a4b\u0a17 \u0a0a\u0a30\u0a1c\u0a3e",
    "purpose.Urban Development": "\u0a38\u0a3c\u0a39\u0a3f\u0a30\u0a40 \u0a35\u0a3f\u0a15\u0a3e\u0a38",
    "csv.id": "\u0a06\u0a08\u0a21\u0a40",
    "csv.title": "\u0a38\u0a3f\u0a30\u0a32\u0a47\u0a16",
    "csv.purpose": "\u0a2e\u0a15\u0a38\u0a26",
    "csv.state": "\u0a30\u0a3e\u0a1c",
    "csv.district": "\u0a1c\u0a3c\u0a3f\u0a32\u0a4d\u0a39\u0a3e",
    "csv.area": "\u0a30\u0a15\u0a2c\u0a3e (\u0a39\u0a48\u0a15\u0a1f\u0a47\u0a05\u0a30)",
    "csv.families": "\u0a2a\u0a4d\u0a30\u0a2d\u0a3e\u0a35\u0a3f\u0a24 \u0a2a\u0a30\u0a3f\u0a35\u0a3e\u0a30",
    "csv.comp": "\u0a2e\u0a41\u0a06\u0a35\u0a1c\u0a3c\u0a3e (\u0a15\u0a30\u0a4b\u0a5c)",
    "csv.stage": "\u0a2e\u0a4c\u0a1c\u0a42\u0a26\u0a3e \u0a2a\u0a5c\u0a3e\u0a05",
    "csv.submitted": "\u0a2a\u0a47\u0a38\u0a3c \u0a15\u0a40\u0a24\u0a3e",
    "csv.daysInStage": "\u0a2a\u0a5c\u0a3e\u0a05 \u0a35\u0a3f\u0a71\u0a1a \u0a26\u0a3f\u0a28",
    "csv.atRisk": "\u0a1c\u0a4b\u0a16\u0a2e \u0a35\u0a3f\u0a71\u0a1a",
    "csv.yes": "\u0a39\u0a3e\u0a02",
    "csv.no": "\u0a28\u0a39\u0a40\u0a02",
  },
};

function csvT(lang, key){
  return (CSV_I18N[lang] && CSV_I18N[lang][key]) || CSV_I18N.en[key] || key;
}

module.exports = { CSV_I18N, csvT };
