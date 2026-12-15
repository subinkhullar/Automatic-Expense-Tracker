/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: charts.js
 * Purpose: Centralized Data Visualization Engine powered by Chart.js with
 *          theme-aware palettes (Light / Dark / System), instance lifecycle
 *          management, PDF image export helpers, and resilient offline canvas
 *          fallbacks when Chart.js is unavailable.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const _instances = new Map();

  /**
   * Resolves active CSS theme colors dynamically so charts always match
   * Light Mode, Dark Mode, or System Theme.
   */
  function getThemePalette() {
    const styles = getComputedStyle(document.documentElement);
    const textPrimary = styles.getPropertyValue('--text-primary').trim() || '#0f172a';
    const textMuted = styles.getPropertyValue('--text-muted').trim() || '#64748b';
    const borderColor = styles.getPropertyValue('--border-color').trim() || 'rgba(148,163,184,0.22)';
    const surface = styles.getPropertyValue('--bg-surface-solid').trim() || '#ffffff';

    return {
      textPrimary,
      textMuted,
      gridColor: borderColor,
      surface,
      primary: '#2563eb',
      primarySoft: 'rgba(37, 99, 235, 0.18)',
      secondary: '#0ea5e9',
      success: '#10b981',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#ef4444',
      dangerSoft: 'rgba(239, 68, 68, 0.18)',
      warning: '#f59e0b',
      purple: '#8b5cf6',
      palette: [
        '#2563eb', '#10b981', '#f97316', '#ec4899', '#8b5cf6',
        '#0ea5e9', '#eab308', '#14b8a6', '#ef4444', '#6366f1',
        '#06b6d4', '#a855f7'
      ]
    };
  }

  function destroyChart(canvasId) {
    const existing = _instances.get(canvasId);
    if (existing) {
      try {
        existing.destroy();
      } catch (_) {
        // Ignore cleanup errors
      }
      _instances.delete(canvasId);
    }
  }

  /**
   * Draws a clean native Canvas message if Chart.js is unavailable or dataset is empty.
   */
  function drawCanvasNotice(canvas, message) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || canvas.width || 300;
    const h = rect.height || canvas.height || 180;
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    const pal = getThemePalette();
    ctx.fillStyle = pal.textMuted;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, w / 2, h / 2);
  }

  /**
   * Renders a Chart.js instance safely with fallback protection.
   */
  function createOrUpdate(canvasId, configBuilder) {
    const canvas = typeof canvasId === 'string' ? document.getElementById(canvasId) : canvasId;
    if (!canvas) return null;

    const key = canvas.id || canvasId;
    destroyChart(key);

    if (typeof global.Chart === 'undefined') {
      drawCanvasNotice(canvas, 'Chart visualization offline — connect once to cache Chart.js');
      return null;
    }

    const config = configBuilder(getThemePalette());
    if (!config) {
      drawCanvasNotice(canvas, 'No financial data for selected period');
      return null;
    }

    const instance = new global.Chart(canvas.getContext('2d'), config);
    _instances.set(key, instance);
    return instance;
  }

  /**
   * 1. Financial Health Score Semi-Doughnut Gauge (0–100)
   */
  function renderHealthGauge(canvasId, score) {
    const clamped = Math.max(0, Math.min(100, Number(score) || 0));
    const color =
      clamped >= 80 ? '#10b981' :
      clamped >= 60 ? '#2563eb' :
      clamped >= 40 ? '#f59e0b' : '#ef4444';

    return createOrUpdate(canvasId, (pal) => ({
      type: 'doughnut',
      data: {
        labels: ['Score', 'Remaining'],
        datasets: [{
          data: [clamped, 100 - clamped],
          backgroundColor: [color, pal.gridColor],
          borderWidth: 0,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        rotation: -90,
        circumference: 180,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false }
        }
      }
    }));
  }

  /**
   * 2. Line / Area Trend Chart (Income vs Expenses)
   */
  function renderTrendChart(canvasId, labels, incomeSeries, expenseSeries, mode = 'area', currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length) return null;
      const fill = mode === 'area';
      return {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Income',
              data: incomeSeries,
              borderColor: pal.success,
              backgroundColor: fill ? pal.successSoft : 'transparent',
              fill,
              tension: 0.35,
              pointRadius: 2.5,
              borderWidth: 2.5
            },
            {
              label: 'Expenses',
              data: expenseSeries,
              borderColor: pal.danger,
              backgroundColor: fill ? pal.dangerSoft : 'transparent',
              fill,
              tension: 0.35,
              pointRadius: 2.5,
              borderWidth: 2.5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary, usePointStyle: true } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
              }
            }
          },
          scales: {
            x: {
              ticks: { color: pal.textMuted, maxTicksLimit: 10 },
              grid: { display: false }
            },
            y: {
              beginAtZero: true,
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 3. Doughnut / Pie Chart for Category Breakdown
   */
  function renderCategoryChart(canvasId, labels, values, colors, chartType = 'doughnut', currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length || values.every((v) => v <= 0)) return null;
      return {
        type: chartType,
        data: {
          labels,
          datasets: [{
            data: values,
            backgroundColor: colors && colors.length ? colors : pal.palette,
            borderColor: pal.surface,
            borderWidth: 2,
            hoverOffset: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: chartType === 'doughnut' ? '64%' : '0%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: pal.textPrimary, boxWidth: 12, padding: 12 }
            },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const total = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
                  const pct = ((ctx.parsed / total) * 100).toFixed(1);
                  return `${ctx.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed, currency)} (${pct}%)`;
                }
              }
            }
          }
        }
      };
    });
  }

  /**
   * 4. Multi-Series Bar + Line Chart (Income, Expenses & Savings)
   */
  function renderIncomeExpenseSavingsChart(canvasId, labels, incomes, expenses, savings, currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length) return null;
      return {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Income',
              data: incomes,
              backgroundColor: 'rgba(16, 185, 129, 0.78)',
              borderRadius: 6
            },
            {
              label: 'Expenses',
              data: expenses,
              backgroundColor: 'rgba(239, 68, 68, 0.78)',
              borderRadius: 6
            },
            {
              type: 'line',
              label: 'Net Savings',
              data: savings,
              borderColor: pal.primary,
              backgroundColor: pal.primarySoft,
              borderWidth: 2.5,
              tension: 0.3,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary, usePointStyle: true } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
              }
            }
          },
          scales: {
            x: { ticks: { color: pal.textMuted }, grid: { display: false } },
            y: {
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 5. Stacked Bar Chart for Category Trends
   */
  function renderStackedCategoryTrends(canvasId, labels, datasets, currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length || !datasets.length) return null;
      return {
        type: 'bar',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary, boxWidth: 12 } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
              }
            }
          },
          scales: {
            x: { stacked: true, ticks: { color: pal.textMuted }, grid: { display: false } },
            y: {
              stacked: true,
              beginAtZero: true,
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 6. Cash Flow & Balance Forecast Chart
   */
  function renderForecastChart(canvasId, labels, actualSeries, projectedSeries, currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length) return null;
      return {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Historical Balance',
              data: actualSeries,
              borderColor: pal.primary,
              backgroundColor: pal.primarySoft,
              fill: true,
              tension: 0.3,
              borderWidth: 2.5
            },
            {
              label: 'Projected Forecast',
              data: projectedSeries,
              borderColor: pal.secondary,
              borderDash: [6, 5],
              backgroundColor: 'rgba(14, 165, 233, 0.12)',
              fill: true,
              tension: 0.3,
              borderWidth: 2.5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary } },
            tooltip: {
              callbacks: {
                label: (ctx) => ctx.parsed.y !== null
                  ? `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
                  : ''
              }
            }
          },
          scales: {
            x: { ticks: { color: pal.textMuted }, grid: { display: false } },
            y: {
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 7. Net Worth Assets vs Liabilities vs Net Worth Trend
   */
  function renderNetWorthChart(canvasId, labels, assetsSeries, liabilitiesSeries, netWorthSeries, currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length) return null;
      return {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Net Worth',
              data: netWorthSeries,
              borderColor: pal.primary,
              backgroundColor: pal.primarySoft,
              fill: true,
              tension: 0.35,
              borderWidth: 3
            },
            {
              label: 'Total Assets',
              data: assetsSeries,
              borderColor: pal.success,
              fill: false,
              tension: 0.35,
              borderWidth: 2
            },
            {
              label: 'Total Liabilities',
              data: liabilitiesSeries,
              borderColor: pal.danger,
              fill: false,
              tension: 0.35,
              borderWidth: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
              }
            }
          },
          scales: {
            x: { ticks: { color: pal.textMuted }, grid: { display: false } },
            y: {
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 8. Account Balance Timeline Chart
   */
  function renderAccountTimelineChart(canvasId, labels, datasets, currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length || !datasets.length) return null;
      return {
        type: 'line',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: pal.textPrimary } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${global.ExpenseDB.formatCurrency(ctx.parsed.y, currency)}`
              }
            }
          },
          scales: {
            x: { ticks: { color: pal.textMuted, maxTicksLimit: 10 }, grid: { display: false } },
            y: {
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            }
          }
        }
      };
    });
  }

  /**
   * 9. Horizontal Bar Chart (e.g., Top Merchants)
   */
  function renderHorizontalBarChart(canvasId, labels, values, labelTitle = 'Spend', currency = 'INR') {
    return createOrUpdate(canvasId, (pal) => {
      if (!labels.length) return null;
      return {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: labelTitle,
            data: values,
            backgroundColor: pal.palette.slice(0, labels.length),
            borderRadius: 6
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => global.ExpenseDB.formatCurrency(ctx.parsed.x, currency)
              }
            }
          },
          scales: {
            x: {
              beginAtZero: true,
              ticks: {
                color: pal.textMuted,
                callback: (v) => global.ExpenseDB.formatCurrency(v, currency)
              },
              grid: { color: pal.gridColor }
            },
            y: { ticks: { color: pal.textPrimary }, grid: { display: false } }
          }
        }
      };
    });
  }

  /**
   * 10. Lightweight Sparkline Renderer for Account Cards (Canvas 2D directly for ultra-fast rendering)
   */
  function renderMiniSparkline(canvasEl, points, color = '#2563eb') {
    if (!canvasEl || !Array.isArray(points) || points.length === 0) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    const w = canvasEl.width || 180;
    const h = canvasEl.height || 42;
    ctx.clearRect(0, 0, w, h);

    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = max - min || 1;
    const pad = 4;

    ctx.beginPath();
    points.forEach((val, idx) => {
      const x = points.length === 1 ? w / 2 : (idx / (points.length - 1)) * (w - pad * 2) + pad;
      const y = h - pad - ((val - min) / range) * (h - pad * 2);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  /**
   * Exports a rendered Chart.js canvas as a PNG Data URL for jsPDF embedding.
   */
  function getChartImage(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    try {
      return canvas.toDataURL('image/png', 0.95);
    } catch (_) {
      return null;
    }
  }

  global.ExpenseCharts = {
    getThemePalette,
    destroyChart,
    renderHealthGauge,
    renderTrendChart,
    renderCategoryChart,
    renderIncomeExpenseSavingsChart,
    renderStackedCategoryTrends,
    renderForecastChart,
    renderNetWorthChart,
    renderAccountTimelineChart,
    renderHorizontalBarChart,
    renderMiniSparkline,
    getChartImage
  };
})(window);
