import { useEffect, useRef, type CanvasHTMLAttributes } from 'react';

/** A canvas that draws again when `draw` or its size changes. Give a stable `draw` (useCallback). */
export function Canvas({ draw, ...rest }: { draw: (canvas: HTMLCanvasElement) => void } & CanvasHTMLAttributes<HTMLCanvasElement>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const paint = () => canvas.clientWidth > 0 && canvas.clientHeight > 0 && draw(canvas);
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);
  return <canvas ref={ref} {...rest} />;
}
