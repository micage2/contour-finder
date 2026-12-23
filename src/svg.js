const NS = 'http://www.w3.org/2000/svg';

class Svg {
    #doc;

    constructor({ id = '', width = 600, height = 400 }) {
        this.#doc = document.createElementNS(NS, 'svg');
        this.#doc.id ?? id;
        this.#doc.setAttribute('width', width);
        this.#doc.setAttribute('height', height);
        this.#doc.setAttribute('viewBox', `0 0 ${width} ${height}`);
        
        this.main = document.createElementNS(NS, 'g');
        
        this.#doc.appendChild(this.main);
        // this.main.style.transform = `matrix(1, 0, 0, -1, 0, ${height * 1.2 - 100})`;
    }

    get doc() { return this.#doc; }

    createPolyLine({points, color = '#888'}) {
        const polyline = document.createElementNS(NS, 'polyline');

        polyline.setAttribute('points', points);
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('stroke', color);
        polyline.setAttribute('stroke-width', '1');
        polyline.setAttribute('vector-effect', 'non-scaling-stroke');

        this.main.appendChild(polyline);
    }

    createGroup({ name, id = '', cls = '' }) {
        return document.createElementNS(NS, 'polyline');
    }

    clear() {
        this.main.innerHTML = '';
    }
};

export default Svg;