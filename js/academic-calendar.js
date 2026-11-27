// ============================================
// ACADEMIC CALENDAR PDF VIEWER MODULE
// Uses PDF.js to render the Academic Calendar inline
// Supports zooming, pagination, and downloading
// ============================================

const AcademicCalendarViewer = {
    pdfDoc: null,
    pageNum: 1,
    pageRendering: false,
    pageNumPending: null,
    scale: 1.0,
    canvas: null,
    ctx: null,
    resizeTimeout: null,
    listenersBound: false,
    loaded: false,
    loadingPromise: null,
    pdfJsUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
    pdfWorkerUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js',

    // Academic Calendar URL Configuration
    // Option 1: Remote URL directly from GitHub user-attachments (Commented out)
    // pdfUrl: 'https://github.com/user-attachments/files/28764200/Academic.Calendar.2026.pdf',

    // Option 2: Local fallback URL (Active by default globally as requested)
    pdfUrl: 'doc/academic-calendar-2026-IMG_0001.pdf',

    isCalendarSectionVisible() {
        const infoSection = document.getElementById('info');
        if (!infoSection) return false;
        const hash = (window.location.hash || '').toLowerCase();
        if (hash === '#info' || hash === '#book-session' || hash === '#academic-calendar-section') {
            return true;
        }
        return infoSection.style.display === 'block';
    },

    ensurePdfJsLoaded() {
        if (typeof pdfjsLib !== 'undefined') return Promise.resolve();
        if (this.loadingPromise) return this.loadingPromise;

        this.loadingPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = this.pdfJsUrl;
            script.async = true;
            script.onload = () => resolve();
            script.onerror = (err) => {
                this.loadingPromise = null;
                reject(err);
            };
            document.head.appendChild(script);
        });
        return this.loadingPromise;
    },

    init() {
        // If it's a mobile viewport, do not load the PDF canvas rendering engine
        if (window.innerWidth <= 768) {
            return;
        }

        this.canvas = document.getElementById('pdf-render-canvas');
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext('2d');

        // Update download link dynamically to match the selected pdfUrl
        const floatingDownloadBtn = document.getElementById('floating-download-btn');
        if (floatingDownloadBtn) floatingDownloadBtn.href = this.pdfUrl;

        if (!this.listenersBound) {
            this.setupEventListeners();
            this.listenersBound = true;
        }

        // Only load PDF.js & the PDF document when #info is actually visible
        if (this.isCalendarSectionVisible()) {
            if (!this.loaded) {
                this.loaded = true;
                this.loadPDF();
            }
        } else {
            this.unload();
        }
    },

    unload() {
        if (this.pdfDoc) {
            try {
                this.pdfDoc.destroy();
            } catch (e) {
                // Ignore cleanup errors
            }
            this.pdfDoc = null;
        }
        if (this.canvas) {
            this.canvas.width = 0;
            this.canvas.height = 0;
        }
        this.pageRendering = false;
        this.pageNumPending = null;
        this.loaded = false;
    },

    setupEventListeners() {
        const prevBtn = document.getElementById('prev-page');
        const nextBtn = document.getElementById('next-page');
        const zoomInBtn = document.getElementById('zoom-in');
        const zoomOutBtn = document.getElementById('zoom-out');
        const zoomFitBtn = document.getElementById('zoom-fit');
        const toggleBtn = document.getElementById('toggle-controls-btn');
        const controlsGroup = document.getElementById('calendar-controls-group');

        if (prevBtn) prevBtn.addEventListener('click', () => this.onPrevPage());
        if (nextBtn) nextBtn.addEventListener('click', () => this.onNextPage());
        if (zoomInBtn) zoomInBtn.addEventListener('click', () => this.onZoomIn());
        if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => this.onZoomOut());
        if (zoomFitBtn) zoomFitBtn.addEventListener('click', () => this.onZoomFit());

        if (toggleBtn && controlsGroup) {
            toggleBtn.addEventListener('click', () => {
                const isVisible = controlsGroup.classList.toggle('visible');
                if (isVisible) {
                    toggleBtn.innerHTML = '<i class="fas fa-sliders-h"></i> Hide Controls';
                } else {
                    toggleBtn.innerHTML = '<i class="fas fa-sliders-h"></i> Show Controls';
                }
            });
        }

        // Setup Drag-to-Scroll / Panning for Desktop
        const viewport = document.querySelector('.pdf-viewer-viewport');
        if (viewport) {
            let isDown = false;
            let startX, startY;
            let scrollLeft, scrollTop;

            viewport.addEventListener('mousedown', (e) => {
                const canvas = document.getElementById('pdf-render-canvas');
                if (canvas && (canvas.clientWidth > viewport.clientWidth || canvas.clientHeight > viewport.clientHeight)) {
                    isDown = true;
                    viewport.classList.add('grabbing');
                    startX = e.pageX - viewport.offsetLeft;
                    startY = e.pageY - viewport.offsetTop;
                    scrollLeft = viewport.scrollLeft;
                    scrollTop = viewport.scrollTop;
                }
            });

            viewport.addEventListener('mouseleave', () => {
                isDown = false;
                viewport.classList.remove('grabbing');
            });

            viewport.addEventListener('mouseup', () => {
                isDown = false;
                viewport.classList.remove('grabbing');
            });

            viewport.addEventListener('mousemove', (e) => {
                if (!isDown) return;
                e.preventDefault();
                const x = e.pageX - viewport.offsetLeft;
                const y = e.pageY - viewport.offsetTop;
                const walkX = (x - startX) * 1.5;
                const walkY = (y - startY) * 1.5;
                viewport.scrollLeft = scrollLeft - walkX;
                viewport.scrollTop = scrollTop - walkY;
            });
        }

        // Handle window resize to adjust fit width dynamically
        window.addEventListener('resize', () => {
            if (this.pdfDoc) {
                if (this.resizeTimeout) clearTimeout(this.resizeTimeout);
                this.resizeTimeout = setTimeout(() => {
                    this.adjustScaleForWidth();
                }, 200);
            }
        });
    },

    async loadPDF() {
        const loadingSpinner = document.getElementById('pdf-loading-spinner');
        const errorMsg = document.getElementById('pdf-error-message');

        // Check if page is loaded via file:// protocol (local file execution)
        if (window.location.protocol === 'file:') {
            console.log('Local file protocol detected. Inline preview is disabled due to browser CORS policies under file://. Showing manual download/open option.');
            if (loadingSpinner) loadingSpinner.style.display = 'none';
            if (errorMsg) errorMsg.style.display = 'block';
            if (this.canvas) this.canvas.style.display = 'none';
            
            // Hide controls toggle button since preview is not loaded
            const toggleBtn = document.getElementById('toggle-controls-btn');
            if (toggleBtn) toggleBtn.style.display = 'none';
            return;
        }

        try {
            await this.ensurePdfJsLoaded();

            // Configure PDF.js worker
            if (typeof pdfjsLib !== 'undefined') {
                pdfjsLib.GlobalWorkerOptions.workerSrc = this.pdfWorkerUrl;

                // Load document
                this.pdfDoc = await pdfjsLib.getDocument(this.pdfUrl).promise;

                // If user navigated away while PDF was loading, immediately release it
                if (!this.isCalendarSectionVisible()) {
                    this.unload();
                    return;
                }

                const pageCountElement = document.getElementById('page-count');
                if (pageCountElement) {
                    pageCountElement.textContent = this.pdfDoc.numPages;
                }

                // Adjust scale to fit the initial container width and render
                this.adjustScaleForWidth();

                if (loadingSpinner) loadingSpinner.style.display = 'none';
            } else {
                throw new Error('pdfjsLib is not loaded');
            }
        } catch (error) {
            console.error('Error loading PDF with PDF.js:', error);
            if (loadingSpinner) loadingSpinner.style.display = 'none';
            if (errorMsg) errorMsg.style.display = 'block';
            if (this.canvas) this.canvas.style.display = 'none';
            
            // Hide controls toggle button
            const toggleBtn = document.getElementById('toggle-controls-btn');
            if (toggleBtn) toggleBtn.style.display = 'none';
        }
    },

    adjustScaleForWidth() {
        if (!this.pdfDoc) return;

        // Get container width
        const viewportContainer = document.querySelector('.pdf-viewer-viewport');
        if (!viewportContainer) return;
        const containerWidth = viewportContainer.clientWidth - 30; // padding offset

        // Get viewport of current page at scale 1.0 to check its width
        this.pdfDoc.getPage(this.pageNum).then(page => {
            const viewport = page.getViewport({ scale: 1.0 });

            // Calculate scale to fit width
            const fitScale = containerWidth / viewport.width;

            // Limit fitScale to reasonable bounds (0.5 to 1.5) to conserve canvas bitmap RAM
            this.scale = Math.min(Math.max(fitScale, 0.5), 1.5);

            this.updateZoomIndicator();
            this.renderPage(this.pageNum);
        });
    },

    renderPage(num) {
        if (!this.pdfDoc) return;
        this.pageRendering = true;

        // Using promise to fetch the page
        this.pdfDoc.getPage(num).then(page => {
            const viewport = page.getViewport({ scale: this.scale });
            this.canvas.height = viewport.height;
            this.canvas.width = viewport.width;

            // Render PDF page into canvas context
            const renderContext = {
                canvasContext: this.ctx,
                viewport: viewport
            };
            const renderTask = page.render(renderContext);

            // Wait for rendering to finish
            renderTask.promise.then(() => {
                this.pageRendering = false;
                this.updateButtonStates();
                if (this.pageNumPending !== null) {
                    // New page rendering is pending
                    this.renderPage(this.pageNumPending);
                    this.pageNumPending = null;
                }
            });
        });

        // Update page counters
        const pageNumElement = document.getElementById('page-num');
        if (pageNumElement) {
            pageNumElement.textContent = num;
        }
    },

    queueRenderPage(num) {
        if (this.pageRendering) {
            this.pageNumPending = num;
        } else {
            this.renderPage(num);
        }
    },

    updateButtonStates() {
        const prevBtn = document.getElementById('prev-page');
        const nextBtn = document.getElementById('next-page');
        if (prevBtn) prevBtn.disabled = (this.pageNum <= 1);
        if (nextBtn) nextBtn.disabled = (this.pdfDoc ? this.pageNum >= this.pdfDoc.numPages : true);
    },

    onPrevPage() {
        if (this.pageNum <= 1) return;
        this.pageNum--;
        this.queueRenderPage(this.pageNum);
    },

    onNextPage() {
        if (!this.pdfDoc || this.pageNum >= this.pdfDoc.numPages) return;
        this.pageNum++;
        this.queueRenderPage(this.pageNum);
    },

    onZoomIn() {
        if (this.scale >= 3.0) return;
        this.scale = parseFloat((this.scale + 0.2).toFixed(1));
        this.updateZoomIndicator();
        this.queueRenderPage(this.pageNum);
    },

    onZoomOut() {
        if (this.scale <= 0.5) return;
        this.scale = parseFloat((this.scale - 0.2).toFixed(1));
        this.updateZoomIndicator();
        this.queueRenderPage(this.pageNum);
    },

    onZoomFit() {
        this.adjustScaleForWidth();
    },

    updateZoomIndicator() {
        const zoomPercent = Math.round(this.scale * 100);
        const zoomPercentElement = document.getElementById('zoom-percent');
        if (zoomPercentElement) {
            zoomPercentElement.textContent = `${zoomPercent}%`;
        }
    },

};

// Initialize when DOM is ready and react to SPA hash navigation
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('pdf-render-canvas')) {
        AcademicCalendarViewer.init();
        window.addEventListener('hashchange', () => {
            // Run after spa.js updates section visibility
            setTimeout(() => AcademicCalendarViewer.init(), 0);
        });
    }
});
