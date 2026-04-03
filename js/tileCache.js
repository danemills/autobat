// TileCache - precompute static geometry for tiles to avoid repeated math each frame
(function(global){
    const TileCache = {
        tiles: [],
        init() {
            const size = typeof GRID_SIZE !== 'undefined' ? GRID_SIZE : 9;
            const cs = typeof CELL_SIZE !== 'undefined' ? CELL_SIZE : 64;
            this.tiles = new Array(size);
            for (let y = 0; y < size; y++) {
                this.tiles[y] = new Array(size);
                for (let x = 0; x < size; x++) {
                    const isoX = (x - y) * (cs / 2);
                    const isoY = (x + y) * (cs / 4);

                    const tileBottom = { x: isoX, y: isoY + cs / 2 };
                    const tileLeft = { x: isoX - cs / 2, y: isoY + cs / 4 };
                    const tileRight = { x: isoX + cs / 2, y: isoY + cs / 4 };

                    const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
                    const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };

                    const faceWidth = Math.abs(bottomRight.x - bottomLeft.x) * 0.9;
                    const faceHeight = faceWidth;

                    this.tiles[y][x] = {
                        iso: { x: isoX, y: isoY },
                        tileBottom, tileLeft, tileRight,
                        bottomLeft, bottomRight,
                        faceWidth, faceHeight
                    };
                }
            }
        },
        get(x, y) {
            if (!this.tiles || !this.tiles.length) return null;
            if (y < 0 || y >= this.tiles.length) return null;
            if (x < 0 || x >= this.tiles[y].length) return null;
            return this.tiles[y][x];
        }
    };

    try { TileCache.init(); } catch (e) { console.warn('TileCache init failed', e); }
    global.TileCache = TileCache;
})(window);
