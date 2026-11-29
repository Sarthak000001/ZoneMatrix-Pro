/**
 * ZoneMatrix Pro - Institutional Chart Drawing Engine
 * Zerodha / TradingView style drawing tools for trend observation:
 * - Trend Line, Trend Ray, Horizontal Line, Horizontal Ray, Parallel Channel, Fibonacci Retracement, Measure Ruler
 * - Magnet Mode (Snap to OHLC wicks & bodies)
 * - Interactive Select, Drag, Handle Resize, Color/Style customization, Undo, Delete & Clear All
 * - Persistent storage per symbol in localStorage
 */

(function () {
  'use strict';

  const STORAGE_PREFIX = 'zm_drawings_v1_';
  const COLORS = ['#38bdf8', '#facc15', '#10b981', '#f43f5e', '#c084fc', '#f8fafc'];

  class ChartDrawingManager {
    constructor(chart) {
      this.chart = chart;
      this.symbol = 'DEFAULT';
      this.drawings = [];
      this.history = []; // for undo

      // State
      this.activeTool = 'cursor'; // cursor, trendline, ray, horizontal, horizontal_ray, channel, fib, measure
      this.magnetEnabled = false;
      this.currentColor = '#38bdf8';
      this.currentWidth = 1.8;
      this.currentStyle = 'solid'; // solid, dashed

      this.inProgressPoints = [];
      this.previewPoint = null;
      this.selectedDrawingId = null;
      this.hoveredDrawingId = null;
      this.hoveredHandleIndex = -1;

      // Dragging state
      this.isDraggingShape = false;
      this.isDraggingHandle = false;
      this.dragHandleIndex = -1;
      this.dragStartPos = null;
      this.dragOriginalPoints = null;

      // Build Toolbar & Action Bar DOM
      this.initDOM();
    }

    setSymbol(symbol) {
      if (!symbol || symbol === this.symbol) return;
      this.saveDrawings();
      this.symbol = String(symbol).toUpperCase();
      this.selectedDrawingId = null;
      this.inProgressPoints = [];
      this.loadDrawings();
      this.updateActionBar();
      if (this.chart) this.chart.requestRender();
    }

    /* ------------------------------------------------------------------ */
    /* Persistence                                                        */
    /* ------------------------------------------------------------------ */

    loadDrawings() {
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + this.symbol);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.drawings = Array.isArray(parsed) ? parsed : [];
        } else {
          this.drawings = [];
        }
      } catch (e) {
        console.warn('Failed to load chart drawings:', e);
        this.drawings = [];
      }
    }

    saveDrawings() {
      if (!this.symbol) return;
      try {
        localStorage.setItem(STORAGE_PREFIX + this.symbol, JSON.stringify(this.drawings));
      } catch (e) {
        console.warn('Failed to save chart drawings:', e);
      }
    }

    pushHistory() {
      this.history.push(JSON.stringify(this.drawings));
      if (this.history.length > 30) this.history.shift();
    }

    undo() {
      if (!this.history.length) return;
      const prev = this.history.pop();
      try {
        this.drawings = JSON.parse(prev);
        this.selectedDrawingId = null;
        this.saveDrawings();
        this.updateActionBar();
        if (this.chart) this.chart.requestRender();
      } catch (e) {
        console.warn('Undo failed:', e);
      }
    }

    clearAll() {
      if (!this.drawings.length) return;
      if (confirm(`Clear all ${this.drawings.length} drawing(s) on ${this.symbol}?`)) {
        this.pushHistory();
        this.drawings = [];
        this.selectedDrawingId = null;
        this.saveDrawings();
        this.updateActionBar();
        if (this.chart) this.chart.requestRender();
      }
    }

    deleteSelected() {
      if (!this.selectedDrawingId) return;
      this.pushHistory();
      this.drawings = this.drawings.filter(d => d.id !== this.selectedDrawingId);
      this.selectedDrawingId = null;
      this.saveDrawings();
      this.updateActionBar();
      if (this.chart) this.chart.requestRender();
    }

    /* ------------------------------------------------------------------ */
    /* Toolbar & UI DOM                                                   */
    /* ------------------------------------------------------------------ */

    initDOM() {
      if (!this.chart || !this.chart.container) return;
      const container = this.chart.container;

      // Existing toolbar check
      const oldToolbar = container.querySelector('.chart-draw-toolbar');
      if (oldToolbar) oldToolbar.remove();
      const oldActionBar = container.querySelector('.chart-draw-action-bar');
      if (oldActionBar) oldActionBar.remove();

      // Main Left Drawing Toolbar
      const tb = document.createElement('div');
      tb.className = 'chart-draw-toolbar';
      tb.id = 'chart-draw-toolbar';
      tb.innerHTML = `
        <button class="draw-tool-btn active" data-tool="cursor" title="Cursor / Pan (Esc)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 3l7 18 3-7 7-3L3 3z"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="trendline" title="Trend Line (T) - Observe slopes & breakouts">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="4" y1="20" x2="20" y2="4"/>
            <circle cx="4" cy="20" r="2.5" fill="currentColor"/>
            <circle cx="20" cy="4" r="2.5" fill="currentColor"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="ray" title="Trend Ray (R) - Infinite forward trendline projection">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="4" y1="20" x2="20" y2="4"/>
            <circle cx="4" cy="20" r="2.5" fill="currentColor"/>
            <polyline points="14 4 20 4 20 10"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="horizontal" title="Horizontal Line (H) - Support & Resistance levels">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="2" y1="12" x2="22" y2="12"/>
            <line x1="12" y1="9" x2="12" y2="15"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="horizontal_ray" title="Horizontal Ray - Support level from pivot to future">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="6" y1="12" x2="22" y2="12"/>
            <circle cx="6" cy="12" r="2.5" fill="currentColor"/>
            <polyline points="18 9 22 12 18 15"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="channel" title="Parallel Trend Channel (C) - Ascending/Descending corridor">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="3" y1="17" x2="19" y2="5"/>
            <line x1="5" y1="21" x2="21" y2="9"/>
            <line x1="4" y1="19" x2="20" y2="7" stroke-dasharray="2 2" stroke-opacity="0.6"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="fib" title="Fibonacci Retracement (F) - Golden ratio pullback levels">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="3" y1="4" x2="21" y2="4"/>
            <line x1="3" y1="9" x2="21" y2="9"/>
            <line x1="3" y1="14" x2="21" y2="14"/>
            <line x1="3" y1="20" x2="21" y2="20"/>
          </svg>
        </button>
        <button class="draw-tool-btn" data-tool="measure" title="Measure Ruler - Price & % range and bar count">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="5" width="18" height="14" rx="2" stroke-dasharray="3 2"/>
            <line x1="3" y1="12" x2="21" y2="12"/>
            <line x1="12" y1="5" x2="12" y2="19"/>
          </svg>
        </button>
        <div class="draw-tool-sep"></div>
        <button class="draw-tool-btn" id="btn-draw-magnet" title="Magnet Mode (M) - Snap to OHLC wicks and bodies">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 4v7a8 8 0 0 0 16 0V4"/>
            <line x1="4" y1="9" x2="8" y2="9"/>
            <line x1="16" y1="9" x2="20" y2="9"/>
          </svg>
        </button>
        <div class="draw-tool-sep"></div>
        <button class="draw-tool-btn" id="btn-draw-undo" title="Undo Last Drawing (Ctrl+Z)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 7v6h6"/>
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>
          </svg>
        </button>
        <button class="draw-tool-btn" id="btn-draw-clear" title="Clear All Drawings">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      `;
      container.appendChild(tb);

      // Event Listeners for Toolbar
      tb.querySelectorAll('.draw-tool-btn[data-tool]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const tool = btn.dataset.tool;
          this.setTool(tool);
        });
      });

      const magnetBtn = tb.querySelector('#btn-draw-magnet');
      if (magnetBtn) {
        magnetBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleMagnet();
        });
      }

      const undoBtn = tb.querySelector('#btn-draw-undo');
      if (undoBtn) {
        undoBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.undo();
        });
      }

      const clearBtn = tb.querySelector('#btn-draw-clear');
      if (clearBtn) {
        clearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.clearAll();
        });
      }

      // Floating Context Action Bar (appears above selected drawing)
      const ab = document.createElement('div');
      ab.className = 'chart-draw-action-bar hidden';
      ab.id = 'chart-draw-action-bar';
      ab.innerHTML = `
        <div class="draw-action-colors">
          ${COLORS.map(c => `<button class="color-dot" data-color="${c}" style="background:${c}"></button>`).join('')}
        </div>
        <div class="draw-tool-sep-v"></div>
        <button class="draw-action-btn" id="btn-draw-style" title="Toggle Solid / Dashed">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="2" y1="12" x2="22" y2="12" stroke-dasharray="4 3"/>
          </svg>
        </button>
        <button class="draw-action-btn" id="btn-draw-width" title="Cycle Line Width (1px, 2px, 3px)">
          <span style="font-weight:700;font-size:11px">2px</span>
        </button>
        <div class="draw-tool-sep-v"></div>
        <button class="draw-action-btn text-rose" id="btn-draw-delete" title="Delete Drawing (Del)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      `;
      container.appendChild(ab);

      // Action Bar Events
      ab.querySelectorAll('.color-dot').forEach(dot => {
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          const col = dot.dataset.color;
          this.currentColor = col;
          if (this.selectedDrawingId) {
            const d = this.drawings.find(x => x.id === this.selectedDrawingId);
            if (d) {
              d.color = col;
              this.saveDrawings();
              if (this.chart) this.chart.requestRender();
            }
          }
        });
      });

      const styleBtn = ab.querySelector('#btn-draw-style');
      if (styleBtn) {
        styleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.selectedDrawingId) {
            const d = this.drawings.find(x => x.id === this.selectedDrawingId);
            if (d) {
              d.style = d.style === 'dashed' ? 'solid' : 'dashed';
              this.saveDrawings();
              if (this.chart) this.chart.requestRender();
            }
          }
        });
      }

      const widthBtn = ab.querySelector('#btn-draw-width');
      if (widthBtn) {
        widthBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.selectedDrawingId) {
            const d = this.drawings.find(x => x.id === this.selectedDrawingId);
            if (d) {
              const widths = [1.2, 2.0, 3.2];
              const curIdx = widths.findIndex(w => Math.abs(w - (d.width || 2)) < 0.4);
              const next = widths[(curIdx + 1) % widths.length];
              d.width = next;
              widthBtn.querySelector('span').textContent = `${Math.round(next)}px`;
              this.saveDrawings();
              if (this.chart) this.chart.requestRender();
            }
          }
        });
      }

      const delBtn = ab.querySelector('#btn-draw-delete');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.deleteSelected();
        });
      }

      // Global keyboard shortcuts for drawing tools
      window.addEventListener('keydown', (e) => {
        // Only trigger if chart view is active
        const chartView = document.getElementById('view-chart');
        if (chartView && !chartView.classList.contains('active')) return;
        this.onKeyDown(e);
      });

      this.tbEl = tb;
      this.abEl = ab;
    }

    setTool(tool) {
      this.activeTool = tool;
      this.inProgressPoints = [];
      this.previewPoint = null;
      if (tool !== 'cursor') {
        this.selectedDrawingId = null;
      }
      if (this.tbEl) {
        this.tbEl.querySelectorAll('.draw-tool-btn[data-tool]').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.tool === tool);
        });
      }
      this.updateActionBar();
      if (this.chart) {
        this.chart.canvas.style.cursor = tool === 'cursor' ? 'crosshair' : 'crosshair';
        this.chart.requestRender();
      }
    }

    toggleMagnet() {
      this.magnetEnabled = !this.magnetEnabled;
      const btn = this.tbEl?.querySelector('#btn-draw-magnet');
      if (btn) btn.classList.toggle('active', this.magnetEnabled);
      if (this.chart) this.chart.requestRender();
    }

    updateActionBar() {
      if (!this.abEl) return;
      if (!this.selectedDrawingId || this.activeTool !== 'cursor') {
        this.abEl.classList.add('hidden');
        return;
      }
      const d = this.drawings.find(x => x.id === this.selectedDrawingId);
      if (!d) {
        this.abEl.classList.add('hidden');
        return;
      }

      // Calculate on-screen position of selected drawing
      const coords = this.getDrawingScreenCoords(d);
      if (!coords || !coords.length) {
        this.abEl.classList.add('hidden');
        return;
      }

      let minX = Infinity, minY = Infinity, maxX = -Infinity;
      coords.forEach(pt => {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
      });

      const midX = (minX + maxX) / 2;
      const topY = Math.max(10, minY - 44);

      this.abEl.style.left = `${Math.round(midX)}px`;
      this.abEl.style.top = `${Math.round(topY)}px`;
      this.abEl.classList.remove('hidden');

      const widthBtn = this.abEl.querySelector('#btn-draw-width span');
      if (widthBtn) widthBtn.textContent = `${Math.round(d.width || 2)}px`;
    }

    /* ------------------------------------------------------------------ */
    /* Coordinate & Snapping Helpers                                      */
    /* ------------------------------------------------------------------ */

    _pointToScreen(pt) {
      if (!this.chart || !this.chart.view || !this.chart.candles.length) return null;
      const { startIndex, slot } = this.chart.view;
      const y = this.chart.priceToY(pt.price);

      // Determine candle index
      let candleIndex = pt.index;
      if (pt.time != null) {
        // Find candle by time
        const found = this.chart.candles.findIndex(c => c.time === pt.time);
        if (found >= 0) candleIndex = found;
        else if (this.chart.candles.length > 1) {
          // Approximate by timestamp delta
          const c0 = this.chart.candles[0];
          const cN = this.chart.candles[this.chart.candles.length - 1];
          const dt = (cN.time - c0.time) / (this.chart.candles.length - 1 || 1);
          if (dt > 0) {
            candleIndex = Math.round((pt.time - c0.time) / dt);
          }
        }
      }

      if (candleIndex == null) candleIndex = 0;
      const x = (candleIndex - startIndex) * slot + slot / 2;
      return { x, y, index: candleIndex, price: pt.price };
    }

    _screenToPoint(x, y) {
      if (!this.chart || !this.chart.view || !this.chart.candles.length) return null;
      const { startIndex, slot } = this.chart.view;
      const rawPrice = this.chart.yToPrice(y);

      // Find nearest candle
      const floatIndex = startIndex + (x - slot / 2) / (slot || 1);
      const roundedIndex = Math.round(floatIndex);
      const clampedIndex = Math.max(0, Math.min(this.chart.candles.length - 1, roundedIndex));
      const c = this.chart.candles[clampedIndex];

      if (this.magnetEnabled && c) {
        // Snap to High, Low, Open, Close of this candle
        const candidates = [
          { price: c.high, label: 'High' },
          { price: c.low, label: 'Low' },
          { price: c.open, label: 'Open' },
          { price: c.close, label: 'Close' }
        ];
        let best = candidates[0];
        let bestDist = Math.abs(candidates[0].price - rawPrice);
        for (let i = 1; i < candidates.length; i++) {
          const dist = Math.abs(candidates[i].price - rawPrice);
          if (dist < bestDist) {
            bestDist = dist;
            best = candidates[i];
          }
        }
        const candleX = (clampedIndex - startIndex) * slot + slot / 2;
        const snapY = this.chart.priceToY(best.price);
        return {
          price: best.price,
          time: c.time,
          index: clampedIndex,
          x: candleX,
          y: snapY,
          snapped: true
        };
      }

      return {
        price: rawPrice,
        time: c ? c.time : null,
        index: roundedIndex,
        x,
        y,
        snapped: false
      };
    }

    getDrawingScreenCoords(d) {
      if (!d || !d.points) return [];
      return d.points.map(p => this._pointToScreen(p)).filter(Boolean);
    }

    /* ------------------------------------------------------------------ */
    /* Mouse & Event Interceptors                                         */
    /* ------------------------------------------------------------------ */

    onMouseDown(e, x, y, plotWidth, plotBottom) {
      if (x > plotWidth || y > plotBottom) return false;
      const pt = this._screenToPoint(x, y);
      if (!pt) return false;

      // 1. Cursor Mode: check handles or shape selection
      if (this.activeTool === 'cursor') {
        // Check handle click on selected drawing
        if (this.selectedDrawingId) {
          const d = this.drawings.find(x => x.id === this.selectedDrawingId);
          if (d) {
            const coords = this.getDrawingScreenCoords(d);
            for (let i = 0; i < coords.length; i++) {
              const h = coords[i];
              if (Math.hypot(x - h.x, y - h.y) <= 8) {
                this.isDraggingHandle = true;
                this.dragHandleIndex = i;
                this.dragStartPos = { x, y, price: pt.price, index: pt.index };
                return true;
              }
            }
          }
        }

        // Check clicking on any drawing to select it
        const hit = this.hitTest(x, y);
        if (hit) {
          this.selectedDrawingId = hit.drawing.id;
          this.isDraggingShape = true;
          this.dragStartPos = { x, y, price: pt.price, index: pt.index };
          this.dragOriginalPoints = JSON.parse(JSON.stringify(hit.drawing.points));
          this.updateActionBar();
          this.chart.requestRender();
          return true;
        } else {
          if (this.selectedDrawingId) {
            this.selectedDrawingId = null;
            this.updateActionBar();
            this.chart.requestRender();
          }
          return false; // let chart pan normally
        }
      }

      // 2. Active Drawing Mode
      return this.handleDrawingClick(pt);
    }

    onMouseMove(e, x, y, plotWidth, plotBottom) {
      const pt = this._screenToPoint(x, y);
      if (!pt) return false;
      this.previewPoint = pt;

      // Handle dragging an anchor handle
      if (this.isDraggingHandle && this.selectedDrawingId) {
        const d = this.drawings.find(x => x.id === this.selectedDrawingId);
        if (d && d.points[this.dragHandleIndex]) {
          d.points[this.dragHandleIndex] = {
            price: pt.price,
            time: pt.time,
            index: pt.index
          };
          this.updateActionBar();
          this.chart.requestRender();
          return true;
        }
      }

      // Handle dragging an entire shape
      if (this.isDraggingShape && this.selectedDrawingId && this.dragStartPos && this.dragOriginalPoints) {
        const d = this.drawings.find(x => x.id === this.selectedDrawingId);
        if (d) {
          const dPrice = pt.price - this.dragStartPos.price;
          const dIndex = pt.index - this.dragStartPos.index;
          d.points = this.dragOriginalPoints.map(orig => ({
            price: orig.price + dPrice,
            index: (orig.index || 0) + dIndex,
            time: orig.time // will interpolate by index
          }));
          this.updateActionBar();
          this.chart.requestRender();
          return true;
        }
      }

      // If drawing is in progress, request render for rubberband preview
      if (this.inProgressPoints.length > 0) {
        this.chart.requestRender();
        return true;
      }

      // Cursor hover feedback
      if (this.activeTool === 'cursor') {
        const hit = this.hitTest(x, y);
        this.hoveredDrawingId = hit ? hit.drawing.id : null;
        if (hit && this.chart) {
          this.chart.canvas.style.cursor = 'pointer';
        }
      }

      return false;
    }

    onMouseUp(e) {
      if (this.isDraggingHandle || this.isDraggingShape) {
        this.isDraggingHandle = false;
        this.isDraggingShape = false;
        this.dragStartPos = null;
        this.dragOriginalPoints = null;
        this.saveDrawings();
        this.updateActionBar();
        return true;
      }
      return false;
    }

    onKeyDown(e) {
      if (e.key === 'Escape') {
        this.inProgressPoints = [];
        this.previewPoint = null;
        this.selectedDrawingId = null;
        this.setTool('cursor');
        return true;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedDrawingId) {
        this.deleteSelected();
        return true;
      }
      if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) {
        this.undo();
        return true;
      }
      // Shortcuts
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return false;

      switch (e.key.toLowerCase()) {
        case 't': this.setTool('trendline'); return true;
        case 'r': this.setTool('ray'); return true;
        case 'h': this.setTool('horizontal'); return true;
        case 'c': this.setTool('channel'); return true;
        case 'f': this.setTool('fib'); return true;
        case 'm': this.toggleMagnet(); return true;
      }
      return false;
    }

    /* ------------------------------------------------------------------ */
    /* Drawing Creation State Machine                                     */
    /* ------------------------------------------------------------------ */

    handleDrawingClick(pt) {
      const tool = this.activeTool;

      // 1-click tools: Horizontal Line & Horizontal Ray
      if (tool === 'horizontal' || tool === 'horizontal_ray') {
        this.pushHistory();
        const newDrawing = {
          id: 'draw_' + Date.now(),
          type: tool,
          points: [{ price: pt.price, time: pt.time, index: pt.index }],
          color: this.currentColor,
          width: this.currentWidth,
          style: this.currentStyle
        };
        this.drawings.push(newDrawing);
        this.selectedDrawingId = newDrawing.id;
        this.saveDrawings();
        this.setTool('cursor');
        return true;
      }

      // 2-click tools: Trend Line, Ray, Fibonacci, Measure
      if (tool === 'trendline' || tool === 'ray' || tool === 'fib' || tool === 'measure') {
        if (this.inProgressPoints.length === 0) {
          this.inProgressPoints.push(pt);
          this.chart.requestRender();
          return true;
        } else {
          this.pushHistory();
          const p1 = this.inProgressPoints[0];
          const p2 = pt;
          const newDrawing = {
            id: 'draw_' + Date.now(),
            type: tool,
            points: [
              { price: p1.price, time: p1.time, index: p1.index },
              { price: p2.price, time: p2.time, index: p2.index }
            ],
            color: this.currentColor,
            width: this.currentWidth,
            style: this.currentStyle
          };
          this.drawings.push(newDrawing);
          this.inProgressPoints = [];
          this.selectedDrawingId = newDrawing.id;
          this.saveDrawings();
          this.setTool('cursor');
          return true;
        }
      }

      // 3-click tool: Parallel Channel
      if (tool === 'channel') {
        if (this.inProgressPoints.length === 0) {
          this.inProgressPoints.push(pt);
          this.chart.requestRender();
          return true;
        } else if (this.inProgressPoints.length === 1) {
          this.inProgressPoints.push(pt);
          this.chart.requestRender();
          return true;
        } else {
          this.pushHistory();
          const p1 = this.inProgressPoints[0];
          const p2 = this.inProgressPoints[1];
          const p3 = pt;
          const newDrawing = {
            id: 'draw_' + Date.now(),
            type: 'channel',
            points: [
              { price: p1.price, time: p1.time, index: p1.index },
              { price: p2.price, time: p2.time, index: p2.index },
              { price: p3.price, time: p3.time, index: p3.index }
            ],
            color: this.currentColor,
            width: this.currentWidth,
            style: this.currentStyle
          };
          this.drawings.push(newDrawing);
          this.inProgressPoints = [];
          this.selectedDrawingId = newDrawing.id;
          this.saveDrawings();
          this.setTool('cursor');
          return true;
        }
      }

      return false;
    }

    /* ------------------------------------------------------------------ */
    /* Hit Testing                                                        */
    /* ------------------------------------------------------------------ */

    hitTest(x, y) {
      for (let i = this.drawings.length - 1; i >= 0; i--) {
        const d = this.drawings[i];
        const coords = this.getDrawingScreenCoords(d);
        if (!coords.length) continue;

        if (d.type === 'horizontal') {
          const lineY = coords[0].y;
          if (Math.abs(y - lineY) <= 7) return { drawing: d };
        } else if (d.type === 'horizontal_ray') {
          const lineY = coords[0].y;
          if (Math.abs(y - lineY) <= 7 && x >= coords[0].x - 4) return { drawing: d };
        } else if (d.type === 'trendline' && coords.length >= 2) {
          const dist = this._distToSegment(x, y, coords[0].x, coords[0].y, coords[1].x, coords[1].y);
          if (dist <= 7) return { drawing: d };
        } else if (d.type === 'ray' && coords.length >= 2) {
          const dist = this._distToRay(x, y, coords[0].x, coords[0].y, coords[1].x, coords[1].y);
          if (dist <= 7) return { drawing: d };
        } else if (d.type === 'channel' && coords.length >= 3) {
          const d1 = this._distToSegment(x, y, coords[0].x, coords[0].y, coords[1].x, coords[1].y);
          const dy = coords[2].y - coords[0].y; // parallel offset
          const d2 = this._distToSegment(x, y, coords[0].x, coords[0].y + dy, coords[1].x, coords[1].y + dy);
          if (d1 <= 7 || d2 <= 7) return { drawing: d };
        } else if (d.type === 'fib' && coords.length >= 2) {
          const y1 = coords[0].y, y2 = coords[1].y;
          const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0];
          for (const lvl of levels) {
            const ly = y1 + (y2 - y1) * lvl;
            if (Math.abs(y - ly) <= 5 && x >= Math.min(coords[0].x, coords[1].x) - 10) return { drawing: d };
          }
        } else if (d.type === 'measure' && coords.length >= 2) {
          const minX = Math.min(coords[0].x, coords[1].x), maxX = Math.max(coords[0].x, coords[1].x);
          const minY = Math.min(coords[0].y, coords[1].y), maxY = Math.max(coords[0].y, coords[1].y);
          if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { drawing: d };
        }
      }
      return null;
    }

    _distToSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    _distToRay(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len === 0) return Math.hypot(px - x1, py - y1);
      const udx = dx / len, udy = dy / len;
      const proj = (px - x1) * udx + (py - y1) * udy;
      if (proj < 0) return Math.hypot(px - x1, py - y1);
      const nx = x1 + proj * udx, ny = y1 + proj * udy;
      return Math.hypot(px - nx, py - ny);
    }

    /* ------------------------------------------------------------------ */
    /* Canvas Rendering                                                   */
    /* ------------------------------------------------------------------ */

    render(ctx, plotWidth, plotBottom) {
      if (!ctx || !this.chart || !this.chart.candles.length) return;

      // 1. Render all committed drawings
      for (const d of this.drawings) {
        const isSelected = d.id === this.selectedDrawingId;
        const coords = this.getDrawingScreenCoords(d);
        if (!coords.length) continue;

        ctx.save();
        ctx.strokeStyle = d.color || '#38bdf8';
        ctx.lineWidth = isSelected ? (d.width || 1.8) + 0.8 : (d.width || 1.8);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(d.style === 'dashed' ? [6, 4] : []);

        switch (d.type) {
          case 'trendline': this._renderTrendLine(ctx, coords, isSelected, d); break;
          case 'ray': this._renderRay(ctx, coords, plotWidth, isSelected, d); break;
          case 'horizontal': this._renderHorizontal(ctx, coords[0], plotWidth, isSelected, d); break;
          case 'horizontal_ray': this._renderHorizontalRay(ctx, coords[0], plotWidth, isSelected, d); break;
          case 'channel': this._renderChannel(ctx, coords, isSelected, d); break;
          case 'fib': this._renderFib(ctx, coords, plotWidth, isSelected, d); break;
          case 'measure': this._renderMeasure(ctx, coords, isSelected, d); break;
        }

        // Draw selection handles
        if (isSelected) {
          coords.forEach(pt => this._drawHandle(ctx, pt.x, pt.y, d.color));
        }

        ctx.restore();
      }

      // 2. Render in-progress rubberband preview
      if (this.inProgressPoints.length > 0 && this.previewPoint) {
        ctx.save();
        ctx.strokeStyle = this.currentColor;
        ctx.lineWidth = this.currentWidth;
        ctx.setLineDash([4, 4]);

        const p1 = this._pointToScreen(this.inProgressPoints[0]);
        const pCur = { x: this.previewPoint.x, y: this.previewPoint.y };

        if (this.activeTool === 'trendline' && p1) {
          this._renderTrendLine(ctx, [p1, pCur], true, { color: this.currentColor, inProgress: true });
        } else if (this.activeTool === 'ray' && p1) {
          this._renderRay(ctx, [p1, pCur], plotWidth, true, { color: this.currentColor, inProgress: true });
        } else if (this.activeTool === 'fib' && p1) {
          this._renderFib(ctx, [p1, pCur], plotWidth, true, { color: this.currentColor, inProgress: true });
        } else if (this.activeTool === 'measure' && p1) {
          this._renderMeasure(ctx, [p1, pCur], true, { color: this.currentColor, inProgress: true });
        } else if (this.activeTool === 'channel' && p1) {
          if (this.inProgressPoints.length === 1) {
            this._renderTrendLine(ctx, [p1, pCur], true, { color: this.currentColor, inProgress: true });
          } else if (this.inProgressPoints.length === 2) {
            const p2 = this._pointToScreen(this.inProgressPoints[1]);
            if (p2) this._renderChannel(ctx, [p1, p2, pCur], true, { color: this.currentColor, inProgress: true });
          }
        }

        ctx.restore();
      }

      // 3. Magnet Snap Indicator
      if (this.magnetEnabled && this.previewPoint && this.previewPoint.snapped) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(this.previewPoint.x, this.previewPoint.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    _renderTrendLine(ctx, coords, isSelected, d) {
      if (coords.length < 2) return;
      const [p1, p2] = coords;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Show price difference and angle badge
      if (isSelected || d.inProgress) {
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const angle = -Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
        const dPrice = (p2.price != null && p1.price != null) ? p2.price - p1.price : 0;
        const pct = (p1.price && p1.price > 0) ? (dPrice / p1.price) * 100 : 0;
        const sign = dPrice >= 0 ? '+' : '';
        const tag = `Δ ₹${sign}${dPrice.toFixed(2)} (${sign}${pct.toFixed(1)}%) · ${angle}°`;

        ctx.save();
        ctx.font = 'bold 10px Inter, sans-serif';
        const tw = ctx.measureText(tag).width + 12;
        const midX = (p1.x + p2.x) / 2 - tw / 2;
        const midY = (p1.y + p2.y) / 2 - 18;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = d.color || '#38bdf8';
        ctx.lineWidth = 1;
        this.chart._rr(ctx, midX, midY, tw, 18, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = dPrice >= 0 ? '#34d399' : '#fb7185';
        ctx.textAlign = 'left';
        ctx.fillText(tag, midX + 6, midY + 12.5);
        ctx.restore();
      }
    }

    _renderRay(ctx, coords, plotWidth, isSelected, d) {
      if (coords.length < 2) return;
      const [p1, p2] = coords;
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      let targetX = plotWidth, targetY = p2.y;
      if (Math.abs(dx) > 0.001) {
        const slope = dy / dx;
        targetX = dx > 0 ? plotWidth : 0;
        targetY = p1.y + slope * (targetX - p1.x);
      }
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();
    }

    _renderHorizontal(ctx, pt, plotWidth, isSelected, d) {
      ctx.beginPath();
      ctx.moveTo(0, pt.y);
      ctx.lineTo(plotWidth, pt.y);
      ctx.stroke();

      // Price Tag on Right Axis
      const priceText = `₹${pt.price.toFixed(2)}`;
      ctx.save();
      ctx.font = 'bold 10px Inter, sans-serif';
      const tw = ctx.measureText(priceText).width + 8;
      const tagX = plotWidth + 3, tagY = pt.y - 8;
      ctx.fillStyle = d.color || '#38bdf8';
      this.chart._rr(ctx, tagX, tagY, tw, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(priceText, tagX + tw / 2, tagY + 11.5);
      ctx.restore();
    }

    _renderHorizontalRay(ctx, pt, plotWidth, isSelected, d) {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(plotWidth, pt.y);
      ctx.stroke();

      // Axis Tag
      const priceText = `₹${pt.price.toFixed(2)}`;
      ctx.save();
      ctx.font = 'bold 10px Inter, sans-serif';
      const tw = ctx.measureText(priceText).width + 8;
      const tagX = plotWidth + 3, tagY = pt.y - 8;
      ctx.fillStyle = d.color || '#38bdf8';
      this.chart._rr(ctx, tagX, tagY, tw, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(priceText, tagX + tw / 2, tagY + 11.5);
      ctx.restore();
    }

    _renderChannel(ctx, coords, isSelected, d) {
      if (coords.length < 3) return;
      const [p1, p2, p3] = coords;
      const dy = p3.y - p1.y;

      // Base trendline
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Parallel trendline
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y + dy);
      ctx.lineTo(p2.x, p2.y + dy);
      ctx.stroke();

      // Dashed median midline
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y + dy / 2);
      ctx.lineTo(p2.x, p2.y + dy / 2);
      ctx.stroke();
      ctx.restore();

      // Channel fill
      ctx.save();
      ctx.fillStyle = d.color || '#38bdf8';
      ctx.globalAlpha = 0.08;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p2.x, p2.y + dy);
      ctx.lineTo(p1.x, p1.y + dy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _renderFib(ctx, coords, plotWidth, isSelected, d) {
      if (coords.length < 2) return;
      const [p1, p2] = coords;
      const levels = [
        { ratio: 0.0, label: '0.0% (Swing)', col: '#94a3b8' },
        { ratio: 0.236, label: '23.6%', col: '#f43f5e' },
        { ratio: 0.382, label: '38.2%', col: '#f59e0b' },
        { ratio: 0.500, label: '50.0% (Mid)', col: '#10b981' },
        { ratio: 0.618, label: '61.8% (Golden)', col: '#38bdf8' },
        { ratio: 0.786, label: '78.6%', col: '#a855f7' },
        { ratio: 1.000, label: '100.0% (Base)', col: '#94a3b8' }
      ];

      const startX = Math.min(p1.x, p2.x);
      const endX = Math.max(plotWidth, Math.max(p1.x, p2.x) + 120);
      const dy = p2.y - p1.y;
      const dPrice = (p2.price || 0) - (p1.price || 0);

      // Shaded bands between key levels
      const getLvlY = (r) => p1.y + dy * r;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
      ctx.fillRect(startX, getLvlY(0.382), endX - startX, getLvlY(0.618) - getLvlY(0.382));
      ctx.restore();

      // Lines and Labels
      ctx.save();
      levels.forEach(lvl => {
        const ly = p1.y + dy * lvl.ratio;
        const lp = (p1.price || 0) + dPrice * lvl.ratio;

        ctx.strokeStyle = lvl.col;
        ctx.lineWidth = 1;
        ctx.setLineDash(lvl.ratio === 0.5 || lvl.ratio === 0.618 ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(startX, ly);
        ctx.lineTo(endX, ly);
        ctx.stroke();

        ctx.font = 'bold 9.5px Inter, sans-serif';
        ctx.fillStyle = lvl.col;
        ctx.textAlign = 'left';
        ctx.fillText(`${lvl.label} · ₹${lp.toFixed(2)}`, startX + 6, ly - 3);
      });
      ctx.restore();
    }

    _renderMeasure(ctx, coords, isSelected, d) {
      if (coords.length < 2) return;
      const [p1, p2] = coords;
      const minX = Math.min(p1.x, p2.x), maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y), maxY = Math.max(p1.y, p2.y);
      const w = maxX - minX, h = maxY - minY;

      const dPrice = (p2.price != null && p1.price != null) ? p2.price - p1.price : 0;
      const pct = (p1.price && p1.price > 0) ? (dPrice / p1.price) * 100 : 0;
      const isBull = dPrice >= 0;
      const boxCol = isBull ? '#10b981' : '#ef4444';

      ctx.save();
      // Shaded box
      ctx.fillStyle = isBull ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)';
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeStyle = boxCol;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(minX, minY, w, h);

      // Centered stats tag
      const bars = Math.abs((p2.index || 0) - (p1.index || 0)) + 1;
      const sign = isBull ? '+' : '';
      const text1 = `${sign}₹${dPrice.toFixed(2)} (${sign}${pct.toFixed(2)}%)`;
      const text2 = `${bars} bar${bars === 1 ? '' : 's'}`;

      ctx.font = 'bold 11px Inter, sans-serif';
      const tw = Math.max(ctx.measureText(text1).width, ctx.measureText(text2).width) + 16;
      const bx = minX + w / 2 - tw / 2;
      const by = minY + h / 2 - 18;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = boxCol;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      this.chart._rr(ctx, bx, by, tw, 36, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = boxCol;
      ctx.textAlign = 'center';
      ctx.fillText(text1, bx + tw / 2, by + 15);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px Inter, sans-serif';
      ctx.fillText(text2, bx + tw / 2, by + 29);
      ctx.restore();
    }

    _drawHandle(ctx, x, y, col) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = col || '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  window.ChartDrawingManager = ChartDrawingManager;
})();
