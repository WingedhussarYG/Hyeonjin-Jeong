// Browser edition only: connect this Office page to the Studio host (shared Library, hand-over from the launcher).
if (!window.lucidDesktop) import('./studio/office-entry.js').catch(error => console.warn('Studio host:', error.message));
