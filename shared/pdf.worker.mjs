// Workers have a separate global object. Load the shim here as well as in the viewer.
import './pdf-compat.ts'
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
