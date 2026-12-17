// jsdom exposes WebKitCSSMatrix but cannot render CSS transitions or fire
// transitionend. Select Leaflet's top/left positioning before it loads.
if (typeof window !== 'undefined') {
  Object.assign(window, { L_DISABLE_3D: true });
}
