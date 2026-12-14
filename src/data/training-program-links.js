// Hand-checked links to approved programs' OWN training pages, for /training/programs/.
// Kept apart from src/data/training-programs.js, which scripts/training-programs.py rebuilds
// from the DOH list every month: a refresh never touches this file.
//
// Rules (PRD "From pay questions to training", Phase 2):
// - At most 3 entries while the link test runs. No paid placement. Nothing here changes the
//   order of the list (county, then A to Z).
// - The link goes to the provider's own website (the domain in `host`), to a page about its
//   own HHA or PCA training. Not a job board, not a class date: the page is general training
//   information, and the site never says a class has openings.
// - The key is the program id in training-programs.js. tests/training-programs.test.js fails if
//   a refresh drops or renames that id, so the link can be checked and moved by hand.
// - `checked` is the date a person last opened the page and confirmed the points in `why`.
export default {
  "cooperative-home-care-associates-inc-10458": {
    url: "https://chcany.org/careers/",
    host: "chcany.org",
    checked: "December 14, 2026",
    why: "Cooperative Home Care Associates' own careers page describes its free, state-approved HHA and PCA training in the Bronx (its only Bronx listing is this one, 400 East Fordham Road), in English and Spanish. No class dates."
  },
  "selfhelp-community-services-inc-10018-2": {
    url: "https://selfhelp.net/home-care-training/",
    host: "selfhelp.net",
    checked: "December 14, 2026",
    why: "Selfhelp's own training page describes its free HHA and PCA programs, approved by the NYS Department of Health, and names 520 8th Avenue, New York, NY 10018. No class dates."
  },
  "selfhelp-community-services-inc-11224": {
    url: "https://selfhelp.net/home-care-training/",
    host: "selfhelp.net",
    checked: "December 14, 2026",
    why: "Same Selfhelp page; it names 626 Sheepshead Bay Road, Brooklyn, NY 11224 as a training site. No class dates."
  }
};
