import { isInsideInpaintSurface } from "./inpaint-pointer";
import {useResultComparison} from "./use-result-comparison";
import {normalizeAutomaticComparison} from './automatic-comparison';
import {workflowText} from './workflow-text';
import {clampFocusedInpaintDrag,clipInpaintRegion,type InpaintRegion} from './focused-inpaint';
import {RangeInput} from './components/RangeInput';
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./components/icons";
import { Button } from "./components/ui";
import { droppedImagePath, hasDraggedFiles } from "./drag-drop";
import {
  INPAINT_BRUSH_DIRECT_MAX,
  INPAINT_BRUSH_SLIDER_MAX,
  INPAINT_BRUSH_SLIDER_MIN,
  INPAINT_MASK_GRID_SIZE,
  inpaintBrushSliderValue,
  rasterizeInpaintGridSegment,
  type InpaintBrushPoint,
} from "./inpaint-brush";
import {
  buildBinaryInpaintMask,
  buildInpaintMaskPreview,
} from "./inpaint-mask";
import { desktopUiText } from "./i18n";
import { useAppStore } from "./store";
import { inpaintEditText } from "./inpaint-edit-session";

type MaskSnapshot = { pixels: ImageData; bounds?: InpaintRegion };

function intersectMaskBounds(a: InpaintRegion | undefined, b: InpaintRegion): InpaintRegion {
  if (!a) return b;
  const x = Math.max(a.x,b.x), y = Math.max(a.y,b.y);
  return {x, y, width: Math.max(0,Math.min(a.x+a.width,b.x+b.width)-x),
    height: Math.max(0,Math.min(a.y+a.height,b.y+b.height)-y)};
}

function restoreMaskSnapshot(ctx: CanvasRenderingContext2D, snapshot: MaskSnapshot) {
  const b = snapshot.bounds;
  if (!b) { ctx.putImageData(snapshot.pixels,0,0); return; }
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  if (b.width && b.height) ctx.putImageData(snapshot.pixels,0,0,b.x,b.y,b.width,b.height);
}

function clampZoom(value: number) {
  return Math.min(8, Math.max(1, value));
}

function recolorMaskCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  color: string,
) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  const packed = Number.parseInt(match?.[1] ?? "ffffff", 16);
  const red = (packed >> 16) & 255;
  const green = (packed >> 8) & 255;
  const blue = packed & 255;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < image.data.length; index += 4) {
    if (image.data[index + 3] === 0) continue;
    image.data[index] = red;
    image.data[index + 1] = green;
    image.data[index + 2] = blue;
  }
  ctx.putImageData(image, 0, 0);
}

export function InpaintCanvas({ active = true }: { active?: boolean } = {}) {
  const language = useAppStore((state) => state.settings?.language);
  const openaiEngine = useAppStore((state) => state.settings?.inpaintEngine) === 'openai';
  const workflow=workflowText(language);
  const automaticComparison=useAppStore(s=>normalizeAutomaticComparison(s.settings?.automaticComparison).inpaint);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const loadWorkbenchImage = useAppStore((state) => state.loadWorkbenchImage);
  const currentImage = useAppStore((state) => state.currentImage);
  const comparisonBeforeImage = useAppStore((state) => state.comparisonBeforeImage);
  const comparisonSurface = useAppStore((state) => state.comparisonSurface);
  const brushSize = useAppStore((state) => state.brushSize);
  const setBrushSize = useAppStore((state) => state.setBrushSize);
  const brushOpacity = useAppStore((state) => state.brushOpacity);
  const brushColor = useAppStore((state) => state.brushColor);
  const brushMode = useAppStore((state) => state.brushMode);
  const setBrushMode = useAppStore((state) => state.setBrushMode);
  const brushShape = useAppStore((state) => state.brushShape);
  const setBrushShape = useAppStore((state) => state.setBrushShape);
  const maskRevision = useAppStore((state) => state.maskRevision);
  const setInpaintMask = useAppStore((state) => state.setInpaintMask);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const editSession = useAppStore((state) => state.inpaintEditSession);
  const editRestore = useAppStore((state) => state.inpaintEditRestore);
  const restoringEdit = useAppStore((state) => state.isRestoringInpaintEditSession);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const restoreEdit = useAppStore((state) => state.restoreInpaintEditSession);
  const acknowledgeEditRestore = useAppStore((state) => state.acknowledgeInpaintEditRestore);
  const editText = inpaintEditText(language);
  const region=useAppStore(s=>s.inpaintRegion),setRegion=useAppStore(s=>s.setInpaintRegion);
  const [selectingRegion,setSelectingRegion]=useState(false),[draftRegion,setDraftRegion]=useState<InpaintRegion|null>(null);
  const regionStart=useRef<{x:number;y:number}|null>(null);
  useEffect(()=>{setSelectingRegion(false);setDraftRegion(null);regionStart.current=null;},[workbenchImage?.filePath]);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const initializedEditorRef = useRef<{ image: typeof workbenchImage; revision: number } | null>(null);
  const hydratedRestoreRef = useRef<number | null>(null);
  const compareClipRef = useRef<HTMLDivElement>(null);
  const compareDividerRef = useRef<HTMLButtonElement>(null);
  const compareDraggingRef = useRef(false);
  const compareRectRef = useRef<DOMRect | null>(null);
  const pendingComparePositionRef = useRef(50);
  const compareAnimationFrameRef = useRef<number | null>(null);
  const drawingRef = useRef(false);
  const drawingPointerRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const panningRef = useRef(false);
  const panPointerRef = useRef<number | null>(null);
  const panStartRef = useRef({ clientX: 0, clientY: 0, x: 0, y: 0 });
  const spaceHeldRef = useRef(false);
  const historyRef = useRef<MaskSnapshot[]>([]);
  const redoRef = useRef<MaskSnapshot[]>([]);
  const roundStampCacheRef = useRef(new Map<string, HTMLCanvasElement>());
  const [cursor, setCursor] = useState({ x: 0, y: 0, size: brushSize, visible: false });
  const [previewMaskUrl, setPreviewMaskUrl] = useState("");
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [historyCount, setHistoryCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [stageZoom, setStageZoom] = useState(1);
  const [stagePan, setStagePan] = useState({ x: 0, y: 0 });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const canCompare = Boolean(
    comparisonSurface === "inpaint" &&
    comparisonBeforeImage?.fileUrl &&
    currentImage?.fileUrl &&
    comparisonBeforeImage.fileUrl !== currentImage.fileUrl &&
    (!comparisonBeforeImage.filePath ||
      !currentImage.filePath ||
      comparisonBeforeImage.filePath !== currentImage.filePath),
  );
  const [compareEnabled,setCompareEnabled]=useResultComparison("inpaint",currentImage?.id ?? "",comparisonBeforeImage?.filePath ?? "",canCompare,automaticComparison);
  const [dropOver, setDropOver] = useState(false);
  const [brushSizeDraft, setBrushSizeDraft] = useState(String(brushSize));
  const brushFootprintCells = brushShape === "round"
    ? 2 * Math.round(brushSize / 2) + 1
    : brushSize;
  const brushPixelSize = brushFootprintCells * INPAINT_MASK_GRID_SIZE;
  const sliderBrushSize = inpaintBrushSliderValue(brushSize);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  useEffect(() => setBrushSizeDraft(String(brushSize)), [brushSize]);

  useEffect(() => {
    if (!canvasRef.current || !workbenchImage) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (editRestore) {
      if (hydratedRestoreRef.current === editRestore.revision) return;
      try {
        if (!ctx) throw new Error("Canvas context unavailable.");
        if (editRestore.sourceFilePath !== workbenchImage.filePath || editRestore.width !== workbenchImage.width || editRestore.height !== workbenchImage.height) {
          throw new Error("The editing source changed during restoration.");
        }
        // Prepare the entire restored raster before resizing/clearing the visible canvas.
        let restored: ImageData | null = null;
        if (editRestore.maskRgba) {
          restored = ctx.createImageData(editRestore.width, editRestore.height);
          restored.data.set(buildInpaintMaskPreview(editRestore.maskRgba, editRestore.width, editRestore.height, brushColor));
        }
        canvas.width = editRestore.width;
        canvas.height = editRestore.height;
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (restored) ctx.putImageData(restored, 0, 0);
        historyRef.current = [];
        redoRef.current = [];
        setHistoryCount(0);
        setRedoCount(0);
        setSelectingRegion(false);
        setDraftRegion(null);
        regionStart.current = null;
        drawingRef.current = false;
        drawingPointerRef.current = null;
        lastPointRef.current = null;
        setPreviewMaskUrl("");
        setShowExportPreview(false);
        hydratedRestoreRef.current = editRestore.revision;
        initializedEditorRef.current = { image: workbenchImage, revision: maskRevision };
        if (!editRestore.rollback) setCompareEnabled(false);
        acknowledgeEditRestore(editRestore.revision, true);
      } catch (error) {
        acknowledgeEditRestore(editRestore.revision, false, String(error));
      }
      return;
    }
    // Acknowledging hydration clears its payload, not the mask we just restored.
    if (initializedEditorRef.current?.image === workbenchImage && initializedEditorRef.current.revision === maskRevision) return;
    if (!ctx) return;
    canvas.width = workbenchImage.width || 1;
    canvas.height = workbenchImage.height || 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [];
    redoRef.current = [];
    setHistoryCount(0);
    setRedoCount(0);
    setInpaintMask(null);
    setPreviewMaskUrl("");
    setShowExportPreview(false);
    initializedEditorRef.current = { image: workbenchImage, revision: maskRevision };
  }, [workbenchImage, maskRevision, setInpaintMask, editRestore, acknowledgeEditRestore, setCompareEnabled]);

  useEffect(() => {
    setStageZoom(1);
    setStagePan({ x: 0, y: 0 });
  }, [workbenchImage?.fileUrl]);

  useEffect(() => {
    pendingComparePositionRef.current = 50;
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
      compareAnimationFrameRef.current = null;
    }
    if (compareClipRef.current) compareClipRef.current.style.clipPath = "inset(0 0 0 50%)";
    if (compareDividerRef.current) compareDividerRef.current.style.left = "50%";
  }, [canCompare, comparisonBeforeImage?.fileUrl, currentImage?.fileUrl, automaticComparison]);

  useEffect(() => () => {
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
    }
  }, []);

  const exportMask = useCallback(() => {
    if (useAppStore.getState().isRestoringInpaintEditSession) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const source = ctx.getImageData(0, 0, w, h);
    const { rgba, any } = buildBinaryInpaintMask(source.data, w, h);
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = w;
    maskCanvas.height = h;
    const maskCtx = maskCanvas.getContext("2d");
    if (!maskCtx) return;
    if (!any) {
      setInpaintMask(null);
      setPreviewMaskUrl("");
      setShowExportPreview(false);
      return;
    }
    const binaryImage = maskCtx.createImageData(w, h);
    binaryImage.data.set(rgba);
    maskCtx.putImageData(binaryImage, 0, 0);
    const dataUrl = maskCanvas.toDataURL("image/png");
    setInpaintMask(dataUrl.split(",")[1] ?? null);
    const previewImage = maskCtx.createImageData(w, h);
    previewImage.data.set(buildInpaintMaskPreview(rgba, w, h, brushColor));
    maskCtx.putImageData(previewImage, 0, 0);
    setPreviewMaskUrl(maskCanvas.toDataURL("image/png"));
  }, [brushColor, setInpaintMask]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    recolorMaskCanvas(canvas, ctx, brushColor);
    exportMask();
  }, [brushColor, exportMask]);

  // Commit in source pixels, not CSS pixels. Preserve undo inside the box, but
  // never let undo/redo or clearing the selection resurrect discarded pixels.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!region || !ctx || restoringEdit) return;
    const {x,y,width,height} = region, w=ctx.canvas.width, h=ctx.canvas.height;
    ctx.clearRect(0,0,w,y);
    ctx.clearRect(0,y+height,w,h);
    ctx.clearRect(0,y,x,height);
    ctx.clearRect(x+width,y,w,height);
    for (const entry of [...historyRef.current,...redoRef.current]) {
      entry.bounds = intersectMaskBounds(entry.bounds,region);
    }
    exportMask();
  }, [region, restoringEdit, maskRevision, exportMask]);

  const getPoint = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
      y: (clientY - rect.top) * (canvas.height / Math.max(1, rect.height)),
    };
  }, []);

  const pointerInsideCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const stage = stageRef.current?.getBoundingClientRect();
    return isInsideInpaintSurface(clientX, clientY, rect, stage);
  }, []);

  const updateCursor = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const stageRect = stageRef.current?.getBoundingClientRect() ?? rect;
      const displayScale = rect.width / Math.max(1, canvas.width);
      setCursor({
        x: clientX - stageRect.left,
        y: clientY - stageRect.top,
        size: Math.max(2, brushPixelSize * displayScale),
        visible: pointerInsideCanvas(clientX, clientY),
      });
    },
    [brushPixelSize, pointerInsideCanvas],
  );

  const drawSamples = useCallback(
    (events: ArrayLike<Pick<PointerEvent, "clientX" | "clientY">>) => {
      if (!drawingRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      setShowExportPreview(false);
      ctx.globalCompositeOperation = brushMode === "paint" ? "source-over" : "destination-out";
      ctx.fillStyle = brushMode === "paint" ? brushColor : "#ffffff";
      ctx.imageSmoothingEnabled = false;
      const exactSize = brushSize * INPAINT_MASK_GRID_SIZE;
      const stampColor = brushMode === "paint" ? brushColor : "#ffffff";
      const roundStamp = () => {
        const radius = Math.round(brushSize / 2);
        const diameter = radius * 2 + 1;
        const key = `${diameter}-${stampColor}`;
        const cached = roundStampCacheRef.current.get(key);
        if (cached) return cached;
        const stamp = document.createElement("canvas");
        stamp.width = diameter;
        stamp.height = diameter;
        const stampContext = stamp.getContext("2d");
        if (!stampContext) return stamp;
        stampContext.fillStyle = stampColor;
        for (let deltaY = -radius; deltaY <= radius; deltaY += 1) {
          for (let deltaX = -radius; deltaX <= radius; deltaX += 1) {
            const x = Math.abs(deltaX);
            const y = Math.abs(deltaY);
            const edgeDistance = Math.min(
              Math.hypot(x + 0.5, y + 0.5),
              Math.hypot(x - 0.5, y - 0.5),
            );
            if (edgeDistance <= radius) {
              stampContext.fillRect(deltaX + radius, deltaY + radius, 1, 1);
            }
          }
        }
        if (roundStampCacheRef.current.size >= 24) roundStampCacheRef.current.clear();
        roundStampCacheRef.current.set(key, stamp);
        return stamp;
      };
      const stamp = (point: InpaintBrushPoint) => {
        if (brushShape === "square") {
          ctx.fillRect(
            Math.round(point.x - brushSize / 2) * INPAINT_MASK_GRID_SIZE,
            Math.round(point.y - brushSize / 2) * INPAINT_MASK_GRID_SIZE,
            exactSize,
            exactSize,
          );
          return;
        }
        const radius = Math.round(brushSize / 2);
        const diameter = radius * 2 + 1;
        ctx.drawImage(
          roundStamp(),
          (Math.floor(point.x) - radius) * INPAINT_MASK_GRID_SIZE,
          (Math.floor(point.y) - radius) * INPAINT_MASK_GRID_SIZE,
          diameter * INPAINT_MASK_GRID_SIZE,
          diameter * INPAINT_MASK_GRID_SIZE,
        );
      };
      ctx.save();
      if (region) {
        const bounds = new Path2D();
        bounds.rect(region.x, region.y, region.width, region.height);
        ctx.clip(bounds);
      }
      try {
      for (let index = 0; index < events.length; index += 1) {
        const event = events[index];
        const sourcePoint = getPoint(event.clientX, event.clientY);
        if (!sourcePoint) continue;
        if (
          sourcePoint.x < 0 ||
          sourcePoint.y < 0 ||
          sourcePoint.x >= canvas.width ||
          sourcePoint.y >= canvas.height
        ) {
          lastPointRef.current = null;
          continue;
        }
        const point = {
          x: sourcePoint.x / INPAINT_MASK_GRID_SIZE,
          y: sourcePoint.y / INPAINT_MASK_GRID_SIZE,
        };
        const last = lastPointRef.current;
        if (last) {
          for (const sample of rasterizeInpaintGridSegment(last, point)) stamp(sample);
        } else {
          stamp({ x: Math.round(point.x), y: Math.round(point.y) });
        }
        lastPointRef.current = point;
      }
      } finally { ctx.restore(); }
    },
    [brushColor, brushMode, brushShape, brushSize, getPoint, region],
  );

  // Called once at the start of each new stroke: snapshot the canvas so we can
  // undo back to it, and drop any redo states (a fresh stroke forks history).
  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    historyRef.current.push({pixels:ctx.getImageData(0, 0, canvas.width, canvas.height)});
    if (historyRef.current.length > 40) historyRef.current.shift();
    setHistoryCount(historyRef.current.length);
    redoRef.current = [];
    setRedoCount(0);
  }, []);

  const undoLastStroke = useCallback(() => {
    if (useAppStore.getState().isRestoringInpaintEditSession) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const previous = historyRef.current.pop();
    if (!canvas || !ctx || !previous) return;
    redoRef.current.push({pixels:ctx.getImageData(0, 0, canvas.width, canvas.height)});
    setRedoCount(redoRef.current.length);
    restoreMaskSnapshot(ctx, previous);
    recolorMaskCanvas(canvas, ctx, brushColor);
    setHistoryCount(historyRef.current.length);
    setShowExportPreview(false);
    exportMask();
  }, [brushColor, exportMask]);

  const redoNextStroke = useCallback(() => {
    if (useAppStore.getState().isRestoringInpaintEditSession) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const next = redoRef.current.pop();
    if (!canvas || !ctx || !next) return;
    historyRef.current.push({pixels:ctx.getImageData(0, 0, canvas.width, canvas.height)});
    setHistoryCount(historyRef.current.length);
    restoreMaskSnapshot(ctx, next);
    recolorMaskCanvas(canvas, ctx, brushColor);
    setRedoCount(redoRef.current.length);
    setShowExportPreview(false);
    exportMask();
  }, [brushColor, exportMask]);

  useEffect(() => {
    if (!active) {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
      return;
    }
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
    const isInteractiveControl = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(
        target.closest(
          "button, a[href], [role='button'], [role='menuitem'], [role='menuitemcheckbox'], [role='combobox'], [role='listbox'], [role='slider'], [role='switch'], [role='checkbox'], [role='radio'], summary",
        ),
      );
    const hasBlockingOverlay = () =>
      Boolean(document.querySelector(".modal-backdrop, .app-confirm-backdrop, .shell-palette"));
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (useAppStore.getState().isRestoringInpaintEditSession) return;
      if (hasBlockingOverlay()) return;
      if (event.code === "Space" && !isEditable(event.target) && !isInteractiveControl(event.target)) {
        event.preventDefault();
        spaceHeldRef.current = true;
        setSpaceHeld(true);
        return;
      }
      if (isEditable(event.target)) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoNextStroke();
        else undoLastStroke();
      } else if ((event.ctrlKey || event.metaKey) && key === "y") {
        event.preventDefault();
        redoNextStroke();
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && key === "b") {
        setBrushMode("paint");
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && key === "e") {
        setBrushMode("erase");
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && event.key === "[") {
        event.preventDefault();
        setBrushSize(brushSize - (brushShape === "round" ? 2 : 1));
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && event.key === "]") {
        event.preventDefault();
        setBrushSize(brushSize + (brushShape === "round" ? 2 : 1));
      }
    };
    const keyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    const blur = () => {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    };
  }, [active, brushShape, brushSize, redoNextStroke, setBrushMode, setBrushSize, undoLastStroke]);

  const finishPointer = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>, cancelled = false) => {
      if (panPointerRef.current === event.pointerId) {
        panningRef.current = false;
        panPointerRef.current = null;
        setIsPanning(false);
      }
      if (drawingPointerRef.current === event.pointerId) {
        if (!cancelled) {
          const native = event.nativeEvent;
          const coalesced = native.getCoalescedEvents?.();
          const samples = coalesced?.length ? coalesced : [native];
          drawSamples(samples);
        }
        drawingRef.current = false;
        drawingPointerRef.current = null;
        lastPointRef.current = null;
        exportMask();
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    [drawSamples, exportMask],
  );

  // Capture must not keep a hidden brush cursor alive outside the paint surface.
  // End a stroke once on exit; a fresh press is required to start another one.
  useEffect(() => {
    const blur = () => {
      const canvas = canvasRef.current;
      const pointerId = drawingPointerRef.current ?? panPointerRef.current;
      if (canvas && pointerId !== null) {
        finishPointer({ pointerId, currentTarget: canvas } as React.PointerEvent<HTMLCanvasElement>, true);
      }
      regionStart.current = null;
      setDraftRegion(null);
      setCursor((current) => ({ ...current, visible: false }));
    };
    window.addEventListener("blur", blur);
    return () => window.removeEventListener("blur", blur);
  }, [finishPointer]);

  const imageZoomStyle = { transform: `translate(${stagePan.x}px, ${stagePan.y}px) scale(${stageZoom})` };
  const canvasZoomStyle = {
    transform: `translate(-50%, -50%) translate(${stagePan.x}px, ${stagePan.y}px) scale(${stageZoom})`,
  };
  function handleStageWheel(event: React.WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    const next = clampZoom(stageZoom * (event.deltaY < 0 ? 1.16 : 1 / 1.16));
    if (!rect || next === 1) {
      setStageZoom(next);
      setStagePan({ x: 0, y: 0 });
      return;
    }
    const baseLeft = rect.left - stagePan.x;
    const baseTop = rect.top - stagePan.y;
    const imageX = Math.min(rect.width / stageZoom, Math.max(0, (event.clientX - rect.left) / stageZoom));
    const imageY = Math.min(rect.height / stageZoom, Math.max(0, (event.clientY - rect.top) / stageZoom));
    setStageZoom(next);
    setStagePan({
      x: event.clientX - baseLeft - imageX * next,
      y: event.clientY - baseTop - imageY * next,
    });
  }

  function updateComparePosition(clientX: number) {
    const rect = compareRectRef.current ?? stageRef.current?.getBoundingClientRect() ?? canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    pendingComparePositionRef.current = Math.min(100, Math.max(0, next));
    if (compareAnimationFrameRef.current !== null) return;
    compareAnimationFrameRef.current = requestAnimationFrame(() => {
      const position = pendingComparePositionRef.current;
      if (compareClipRef.current) {
        compareClipRef.current.style.clipPath = `inset(0 0 0 ${position}%)`;
      }
      if (compareDividerRef.current) {
        compareDividerRef.current.style.left = `${position}%`;
      }
      compareAnimationFrameRef.current = null;
    });
  }

  function beginCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    compareDraggingRef.current = true;
    compareRectRef.current = stageRef.current?.getBoundingClientRect() ?? canvasRef.current?.getBoundingClientRect() ?? null;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateComparePosition(event.clientX);
  }

  function moveCompareDivider(event: React.PointerEvent<HTMLButtonElement>) {
    if (compareDraggingRef.current) updateComparePosition(event.clientX);
  }

  function stopCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    compareDraggingRef.current = false;
    compareRectRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleImageDragOver(event: React.DragEvent<HTMLElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDropOver(true);
  }

  async function handleImageDrop(event: React.DragEvent<HTMLElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDropOver(false);
    const filePath = await droppedImagePath(event.dataTransfer);
    if (filePath) void loadWorkbenchFromPath(filePath);
  }

  if (!workbenchImage) {
    return (
      <main
        className="canvas-area"
        onDragOver={handleImageDragOver}
        onDragLeave={() => setDropOver(false)}
        onDrop={handleImageDrop}
      >
        {dropOver && (
          <div className="superdrop-overlay">
            <span>{t("inpaint.dropToLoad")}</span>
          </div>
        )}
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden="true"><Icon name="brush" /></div>
          <h2>{t("inpaint.empty")}</h2>
          <Button variant="primary" className="workbench-empty-action" onClick={() => void loadWorkbenchImage()}>
            <Icon name="folderOpen" aria-hidden="true" />{t("workbench.load")}
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main
      className="canvas-area inpaint-canvas-area"
      onDragOver={handleImageDragOver}
      onDragLeave={() => setDropOver(false)}
      onDrop={handleImageDrop}
    >
      {dropOver && (
        <div className="superdrop-overlay">
          <span>{t("inpaint.dropToLoad")}</span>
        </div>
      )}
      <div className="inpaint-toolbar-viewport" role="region" aria-label={t("inpaint.brushSize")} tabIndex={0} inert={restoringEdit ? true : undefined}>
      <div className="inpaint-mask-toolbar" inert={restoringEdit ? true : undefined}>
        {editSession && currentImage?.id === editSession.resultId ? (
          <button type="button" className="btn" data-testid="inpaint-return-edit"
            disabled={isGenerating || restoringEdit} aria-label={editText.returnEdit} title={editText.hint}
            onClick={() => { void restoreEdit(); }}>
            {restoringEdit ? editText.restoring : editText.returnEdit}
          </button>
        ) : null}
        <button type="button" className="btn" aria-pressed={selectingRegion||!!region} title={openaiEngine ? workflow.regionLabel : workflow.regionHint} onClick={()=>{setSelectingRegion(v=>!v);setCompareEnabled(false);setShowExportPreview(false);}}>{workflow.region}</button>
        {region&&<button type="button" className="btn" onClick={()=>{setRegion(null);setDraftRegion(null);setSelectingRegion(false);}}>{workflow.clearRegion}</button>}
        <button
          type="button"
          className={`btn inpaint-icon-tool ${brushMode === "paint" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setBrushMode("paint")}
          title={`${t("inpaint.paintBrush")} · B`}
          aria-label={t("inpaint.paintBrush")}
          aria-pressed={brushMode === "paint"}
        >
          <Icon name="brush" />
        </button>
        <button
          type="button"
          className={`btn inpaint-icon-tool ${brushMode === "erase" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setBrushMode("erase")}
          title={`${t("inpaint.eraser")} · E`}
          aria-label={t("inpaint.eraser")}
          aria-pressed={brushMode === "erase"}
        >
          <Icon name="eraser" />
        </button>
        <label className="inpaint-toolbar-size" title={t("inpaint.brushSize")}>
          <input
            type="number"
            min={brushShape === "round" ? 2 : 1}
            max={INPAINT_BRUSH_DIRECT_MAX}
            step={1}
            value={brushSizeDraft}
            aria-label={t("inpaint.brushSize")}
            onChange={(event) => setBrushSizeDraft(event.currentTarget.value)}
            onBlur={() => {
              const fallback = brushSize;
              const parsed = Number(brushSizeDraft);
              const minimum = brushShape === "round" ? 2 : 1;
              const next = Number.isFinite(parsed)
                ? Math.max(minimum, Math.min(INPAINT_BRUSH_DIRECT_MAX, Math.round(parsed)))
                : fallback;
              setBrushSizeDraft(String(next));
              setBrushSize(next);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                setBrushSizeDraft(String(brushSize));
                event.currentTarget.blur();
              }
            }}
          />
          <span>{t("inpaint.gridUnit")}</span>
        </label>
        <RangeInput
          className="inpaint-toolbar-range"

          min={INPAINT_BRUSH_SLIDER_MIN}
          max={INPAINT_BRUSH_SLIDER_MAX}
          step={1}
          value={sliderBrushSize}
          aria-label={t("inpaint.brushSize")}
          onChange={(event) => setBrushSize(Number(event.currentTarget.value))}
        />
        <div className="inpaint-toolbar-shapes" role="group" aria-label={t("inpaint.brushShape")}>
          <button
            type="button"
            className={brushShape === "round" ? "active" : ""}
            onClick={() => setBrushShape("round")}
            title={t("inpaint.roundBrush")}
            aria-label={t("inpaint.roundBrush")}
            aria-pressed={brushShape === "round"}
          >
            <span className="inpaint-shape-swatch round" />
          </button>
          <button
            type="button"
            className={brushShape === "square" ? "active" : ""}
            onClick={() => setBrushShape("square")}
            title={t("inpaint.squareBrush")}
            aria-label={t("inpaint.squareBrush")}
            aria-pressed={brushShape === "square"}
          >
            <span className="inpaint-shape-swatch square" />
          </button>
        </div>
        <span className="inpaint-toolbar-divider" />
        <button
          type="button"
          className="btn btn-ghost"
          disabled={historyCount === 0}
          onClick={undoLastStroke}
          title={t("inpaint.undoTitle")}
          aria-label={t("inpaint.undoTitle")}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={redoCount === 0}
          onClick={redoNextStroke}
          title={t("inpaint.redoTitle")}
          aria-label={t("inpaint.redoTitle")}
        >
          <Icon name="redo" />
        </button>
        <button
          type="button"
          className={`btn ${showExportPreview ? "btn-primary" : "btn-ghost"}`}
          disabled={!previewMaskUrl}
          onClick={() => setShowExportPreview((value) => !value)}
          title={t("inpaint.previewMaskTitle")}
          aria-label={showExportPreview ? t("inpaint.backToPaint") : t("inpaint.previewMask")}
          aria-pressed={showExportPreview}
        >
          <Icon name="eye" />
        </button>
        {canCompare ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setCompareEnabled((value) => !value)}
            title={t("inpaint.compareTitle")}
            aria-label={compareEnabled ? t("inpaint.closeCompare") : t("inpaint.beforeAfter")}
          >
            <Icon name="swap" />
          </button>
        ) : null}
        <span className="inpaint-zoom-readout">{Math.round(stageZoom * 100)}%</span>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={stageZoom === 1 && stagePan.x === 0 && stagePan.y === 0}
          onClick={() => {
            setStageZoom(1);
            setStagePan({ x: 0, y: 0 });
          }}
          title={t("inpaint.resetZoom")}
          aria-label={t("inpaint.resetZoom")}
        >
          <Icon name="fitScreen" />
        </button>
      </div>
      </div>
      <div className="inpaint-stage" ref={stageRef} onWheel={handleStageWheel}>
        <img
          className="inpaint-base-img"
          src={compareEnabled && canCompare ? comparisonBeforeImage!.fileUrl : workbenchImage.fileUrl}
          alt={compareEnabled && canCompare ? t("inpaint.beforeAlt") : t("inpaint.baseAlt")}
          draggable={false}
          style={imageZoomStyle}
        />
        {compareEnabled && canCompare ? (
          <>
            <div ref={compareClipRef} className="inpaint-compare-after-clip" style={{ clipPath: "inset(0 0 0 50%)" }}>
              <img
                className="inpaint-compare-img"
                src={currentImage!.fileUrl}
                alt={t("inpaint.afterAlt")}
                draggable={false}
                style={imageZoomStyle}
              />
            </div>
            <button
              ref={compareDividerRef}
              type="button"
              className="compare-divider inpaint-compare-divider"
              style={{ left: "50%" }}
              onPointerDown={beginCompareDragging}
              onPointerMove={moveCompareDivider}
              onPointerUp={stopCompareDragging}
              onPointerCancel={stopCompareDragging}
              aria-label={t("inpaint.dividerLabel")}
              title={t("inpaint.dividerLabel")}
            >
              <span />
            </button>
          </>
        ) : null}
        <canvas
          ref={canvasRef}
          className="inpaint-mask-canvas"
          style={{
            opacity: showExportPreview || (compareEnabled && canCompare) ? 0 : brushOpacity,
            pointerEvents: restoringEdit || (compareEnabled && canCompare) ? "none" : undefined,
            cursor: selectingRegion ? "crosshair" : isPanning ? "grabbing" : spaceHeld ? "grab" : "none",
            ...canvasZoomStyle,
          }}
          onPointerDown={(event) => {
            if (useAppStore.getState().isRestoringInpaintEditSession) return;
            if(selectingRegion&&event.button===0){event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);regionStart.current=getPoint(event.clientX,event.clientY);setDraftRegion(null);return;}
            if (event.button === 1 || spaceHeldRef.current) {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              panningRef.current = true;
              panPointerRef.current = event.pointerId;
              panStartRef.current = {
                clientX: event.clientX,
                clientY: event.clientY,
                x: stagePan.x,
                y: stagePan.y,
              };
              setIsPanning(true);
              setCursor((current) => ({ ...current, visible: false }));
              return;
            }
            if (event.pointerType === "mouse" && event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            updateCursor(event.clientX, event.clientY);
            pushHistory();
            drawingRef.current = true;
            drawingPointerRef.current = event.pointerId;
            lastPointRef.current = null;
            drawSamples([event.nativeEvent]);
          }}
          onPointerMove={(event) => {
            if (useAppStore.getState().isRestoringInpaintEditSession) return;
            if(selectingRegion&&regionStart.current){const point=getPoint(event.clientX,event.clientY),start=regionStart.current;if(point){if(openaiEngine){const x=Math.max(0,Math.min(workbenchImage.width,point.x)),y=Math.max(0,Math.min(workbenchImage.height,point.y));setDraftRegion({x:Math.min(start.x,x),y:Math.min(start.y,y),width:Math.abs(x-start.x),height:Math.abs(y-start.y)});}else{setDraftRegion(clampFocusedInpaintDrag(start,point,workbenchImage.width,workbenchImage.height));}}return;}
            if (panPointerRef.current === event.pointerId && panningRef.current) {
              const start = panStartRef.current;
              setStagePan({
                x: start.x + event.clientX - start.clientX,
                y: start.y + event.clientY - start.clientY,
              });
              return;
            }
            updateCursor(event.clientX, event.clientY);
            if (drawingPointerRef.current !== event.pointerId) return;
            if (!pointerInsideCanvas(event.clientX, event.clientY)) {
              finishPointer(event, true);
              return;
            }
            const native = event.nativeEvent;
            const coalesced = native.getCoalescedEvents?.();
            drawSamples(coalesced?.length ? coalesced : [native]);
          }}
          onPointerEnter={(event) => updateCursor(event.clientX, event.clientY)}
          onPointerUp={(event) => {if(selectingRegion&&regionStart.current){try{if(draftRegion && (openaiEngine || (draftRegion.width >= 32 && draftRegion.height >= 32)))setRegion(openaiEngine ? clipInpaintRegion(draftRegion,workbenchImage.width,workbenchImage.height) : draftRegion);}catch(e){useAppStore.getState().setToast(String(e));}regionStart.current=null;setDraftRegion(null);setSelectingRegion(false);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);return;}finishPointer(event);}}
          onPointerCancel={(event) => {regionStart.current=null;setDraftRegion(null);finishPointer(event, true);}}
          onLostPointerCapture={(event) => {
            regionStart.current = null;
            setDraftRegion(null);
            finishPointer(event, true);
            setCursor((current) => ({ ...current, visible: false }));
          }}
          onPointerLeave={(event) => {
            setCursor((current) => ({ ...current, visible: false }));
            if (drawingPointerRef.current === event.pointerId) finishPointer(event, true);
          }}
        />
        {(draftRegion||region)&&!compareEnabled&&<svg className="inpaint-region-overlay" width={workbenchImage.width} height={workbenchImage.height} viewBox={`0 0 ${workbenchImage.width} ${workbenchImage.height}`} style={canvasZoomStyle} aria-label={workflow.regionLabel}><rect x={(draftRegion||region)!.x} y={(draftRegion||region)!.y} width={(draftRegion||region)!.width} height={(draftRegion||region)!.height} vectorEffect="non-scaling-stroke"/></svg>}
        {showExportPreview && previewMaskUrl ? (
          <img className="inpaint-export-preview" src={previewMaskUrl} alt={t("inpaint.maskPreviewAlt")} draggable={false} style={canvasZoomStyle} />
        ) : null}
        <div
          className="inpaint-cursor soft"
          style={{
            left: cursor.x,
            top: cursor.y,
            width: cursor.size,
            height: cursor.size,
            borderRadius: brushShape === "round" ? "999px" : "3px",
            borderColor: brushColor,
            opacity: cursor.visible && !selectingRegion && !showExportPreview && !spaceHeld && !isPanning ? 1 : 0,
          }}
        />
      </div>
    </main>
  );
}
