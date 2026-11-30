// D3 v7 is vendored as a classic script (assets/js/vendor/d3.min.js, loaded in
// index.html before the modules). This module hands the global to ES modules.

const d3 = window.d3;
if (!d3) {
  throw new Error("D3 not loaded: expected ./assets/js/vendor/d3.min.js before the modules.");
}

export default d3;
