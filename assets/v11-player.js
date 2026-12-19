/* V11 播放器交互增强：仅给进度条补拖拽态，seek 逻辑仍由 app-ui 处理。 */
(function () {
  'use strict';
  function init() {
    var seek = document.getElementById('seek');
    if (!seek || seek.__v11DragBound) return;
    seek.__v11DragBound = true;
    var release = function () { seek.classList.remove('dragging'); };
    seek.addEventListener('pointerdown', function () {
      seek.classList.add('dragging');
    });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
