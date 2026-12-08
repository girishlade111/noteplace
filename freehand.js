class FreeHand {
  status = null; // null / 'ready' / 'drawing'
  points = [];
  path = null;
  svg = null;

  static svgns = 'http://www.w3.org/2000/svg';

  stop() {
    this.status = null;
    this.toggleButton(false);
    this.fieldSetVisible(false);
  }

  ready() {
    this.status = 'ready';
    this.points = [];
    this.toggleButton(true);
    this.fieldSetVisible(true);
    this.createSVG(this);
  }

  toggleButton(go) {
    const cl = _('#btnFreehand').classList;
    if (go) {
      cl.add('btn-primary');
      cl.remove('btn-outline-secondary');
    } else {
      cl.remove('btn-primary');
      cl.add('btn-outline-secondary');
    }
  }

  fieldSetVisible(vis) {
    _('#freehandField').style.display = vis ? '' : 'none';
  }

  createSVG(T) {
    const r = typeof getContainerRect === 'function' ? getContainerRect() : { width: width, height: height };
    T.svg = document.createElementNS(T.svgns, 'svg');
    T.svg.id = 'freehandsvg';
    T.svg.setAttributeNS(null, 'width', r.width);
    T.svg.setAttributeNS(null, 'height', r.height);

    T.path = document.createElementNS(T.svgns, 'path');
    T.path.setAttributeNS(null, 'stroke', APP_SETTINGS.theme === 'dark' ? '#60a5fa' : '#2563eb');
    T.path.setAttributeNS(null, 'fill', 'none');
    T.path.setAttributeNS(null, 'stroke-width', '3');
    T.path.setAttributeNS(null, 'stroke-linecap', 'round');
    T.path.setAttributeNS(null, 'stroke-linejoin', 'round');
    T.svg.appendChild(T.path);

    _('#freehandField').innerHTML = '';
    _('#freehandField').appendChild(T.svg);
    T.svg = _('#freehandsvg');
    T.path = T.svg.childNodes[0];
  }

  draw(T) {
    if (T.points.length > 1) {
      T.path.setAttributeNS(
        null,
        'd',
        'M ' + T.points.map(a => a[0] + ' ' + a[1]).join(' L ')
      );
    }
  }

  constructor() {
    const T = this;
    _('#btnFreehand').onclick = function () {
      if (T.status) {
        T.stop();
      } else {
        T.ready();
      }
    };

    _('#freehandField').onmouseup = function (e) {
      T.stop();
      e.stopPropagation();

      if (T.points.length < 2) {
        if (T.svg && T.svg.parentElement) T.svg.parentElement.removeChild(T.svg);
        return;
      }

      const minPs = [0, 0];
      const maxPs = [0, 0];
      const d = 10;
      [0, 1].forEach(j => {
        minPs[j] = -d + Math.min.apply(Math, T.points.map(a => a[j]));
        T.points.forEach(a => { a[j] -= minPs[j]; });
        maxPs[j] = Math.max.apply(Math, T.points.map(a => a[j]));
      });
      T.draw(T);
      T.svg.setAttribute('width', Math.max(20, maxPs[0] + d));
      T.svg.setAttribute('height', Math.max(20, maxPs[1] + d));
      T.svg.id = '';

      applyAction({
        type: 'A',
        nodes: [{
          text: T.svg.outerHTML,
          mousePos: [minPs[0], minPs[1]],
          style: {
            color: APP_SETTINGS.theme === 'dark' ? '#60a5fa' : '#2563eb',
            strokeWidth: 3,
            fill: 'none'
          }
        }]
      });

      if (T.svg && T.svg.parentElement) {
        T.svg.parentElement.removeChild(T.svg);
      }
    };

    _('#freehandField').onmousedown = function (e) {
      T.status = 'drawing';
      T.points = [];
      const p = typeof toContainerPos === 'function' ? toContainerPos(e.clientX, e.clientY) : [e.clientX, e.clientY];
      T.points.push(p);
      e.stopPropagation();
    };

    _('#freehandField').onmousemove = function (e) {
      if (T.status === 'drawing') {
        const p = typeof toContainerPos === 'function' ? toContainerPos(e.clientX, e.clientY) : [e.clientX, e.clientY];
        T.points.push(p);
        T.draw(T);
      }
      e.stopPropagation();
    };
  }
}
