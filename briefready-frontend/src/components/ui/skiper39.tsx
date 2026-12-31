import { gsap } from "gsap";
import { useEffect, useRef } from "react";

export const DEFAULT_CROWD_SPRITE =
  "https://cdn.21st.dev/assets/localized/abdb8990a7bef8c2f5af3e45f0a3c969c4b0603fba8be92e81347de4ea4e1ed7.png";

export interface CrowdCanvasProps {
  src: string;
  rows?: number;
  cols?: number;
  className?: string;
}

type Peep = {
  image: HTMLImageElement;
  rect: [number, number, number, number];
  width: number;
  height: number;
  x: number;
  y: number;
  anchorY: number;
  scaleX: number;
  walk: gsap.core.Timeline | null;
  render: (ctx: CanvasRenderingContext2D) => void;
};

type Stage = {
  width: number;
  height: number;
};

const CrowdCanvas = ({
  src,
  rows = 15,
  cols = 7,
  className = "",
}: CrowdCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    let initialized = false;

    // Utils
    const randomRange = (min: number, max: number) =>
      min + Math.random() * (max - min);
    const randomIndex = <T,>(array: T[]) => randomRange(0, array.length) | 0;
    const removeFromArray = <T,>(array: T[], i: number) =>
      array.splice(i, 1)[0];
    const removeItemFromArray = <T,>(array: T[], item: T) => {
      const idx = array.indexOf(item);
      if (idx !== -1) removeFromArray(array, idx);
    };
    const removeRandomFromArray = <T,>(array: T[]) =>
      removeFromArray(array, randomIndex(array));
    const getRandomFromArray = <T,>(array: T[]) => array[randomIndex(array)];

    const easeIn = gsap.parseEase("power2.in");

    const resetPeep = (stage: Stage, peep: Peep) => {
      const direction = Math.random() > 0.5 ? 1 : -1;
      const spread = Math.min(250, stage.height * 0.28);
      const bottomPush = Math.min(100, peep.height * 0.22);
      const offsetY = bottomPush - spread * easeIn(Math.random());
      const startY = stage.height - peep.height + offsetY;
      let startX: number;
      let endX: number;

      if (direction === 1) {
        startX = -peep.width;
        endX = stage.width + peep.width;
        peep.scaleX = 1;
      } else {
        startX = stage.width + peep.width;
        endX = -peep.width;
        peep.scaleX = -1;
      }

      peep.x = startX;
      peep.y = startY;
      peep.anchorY = startY;

      return { startY, endX };
    };

    const normalWalk = (peep: Peep, startY: number, endX: number) => {
      const xDuration = 10;
      const yDuration = 0.25;

      const tl = gsap.timeline();
      tl.timeScale(randomRange(0.5, 1.5));
      tl.to(
        peep,
        {
          duration: xDuration,
          x: endX,
          ease: "none",
        },
        0,
      );
      tl.to(
        peep,
        {
          duration: yDuration,
          repeat: Math.floor(xDuration / yDuration),
          yoyo: true,
          y: startY - Math.min(10, Math.max(4, peep.height * 0.04)),
        },
        0,
      );

      return tl;
    };

    const walks = [normalWalk];

    const img = document.createElement("img");
    img.crossOrigin = "anonymous";

    const stage: Stage = { width: 0, height: 0 };
    const allPeeps: Peep[] = [];
    const availablePeeps: Peep[] = [];
    const crowd: Peep[] = [];

    const createPeep = (
      image: HTMLImageElement,
      rect: [number, number, number, number],
    ): Peep => {
      const peep: Peep = {
        image,
        rect,
        width: rect[2],
        height: rect[3],
        x: 0,
        y: 0,
        anchorY: 0,
        scaleX: 1,
        walk: null,
        render: (context: CanvasRenderingContext2D) => {
          context.save();
          context.translate(peep.x, peep.y);
          context.scale(peep.scaleX, 1);
          context.drawImage(
            peep.image,
            peep.rect[0],
            peep.rect[1],
            peep.rect[2],
            peep.rect[3],
            0,
            0,
            peep.width,
            peep.height,
          );
          context.restore();
        },
      };
      return peep;
    };

    const createPeeps = () => {
      const { naturalWidth: width, naturalHeight: height } = img;
      if (!width || !height) return;
      const total = rows * cols;
      const rectWidth = width / rows;
      const rectHeight = height / cols;

      allPeeps.length = 0;
      for (let i = 0; i < total; i++) {
        allPeeps.push(
          createPeep(img, [
            (i % rows) * rectWidth,
            ((i / rows) | 0) * rectHeight,
            rectWidth,
            rectHeight,
          ]),
        );
      }
    };

    const scalePeepsToStage = () => {
      if (!stage.height) return;
      for (const peep of allPeeps) {
        const fitScale = Math.min(1.5, (stage.height * 0.92) / peep.rect[3]);
        peep.width = peep.rect[2] * fitScale;
        peep.height = peep.rect[3] * fitScale;
      }
    };

    const removePeepFromCrowd = (peep: Peep) => {
      removeItemFromArray(crowd, peep);
      availablePeeps.push(peep);
    };

    const addPeepToCrowd = () => {
      const peep = removeRandomFromArray(availablePeeps);
      const { startY, endX } = resetPeep(stage, peep);
      const walk = getRandomFromArray(walks)(peep, startY, endX).eventCallback(
        "onComplete",
        () => {
          if (cancelled) return;
          removePeepFromCrowd(peep);
          addPeepToCrowd();
        },
      );

      peep.walk = walk;
      crowd.push(peep);
      crowd.sort((a, b) => a.anchorY - b.anchorY);
      return peep;
    };

    const initCrowd = () => {
      while (availablePeeps.length) {
        addPeepToCrowd().walk?.progress(Math.random());
      }
    };

    const render = () => {
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(dpr, dpr);
      crowd.forEach((peep) => peep.render(ctx));
      ctx.restore();
    };

    const resize = () => {
      if (!canvas || cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      stage.width = canvas.clientWidth;
      stage.height = canvas.clientHeight;
      if (!stage.width || !stage.height) return;

      canvas.width = stage.width * dpr;
      canvas.height = stage.height * dpr;

      crowd.forEach((peep) => {
        if (peep.walk) peep.walk.kill();
      });

      crowd.length = 0;
      availablePeeps.length = 0;
      scalePeepsToStage();
      availablePeeps.push(...allPeeps);
      initCrowd();
    };

    const init = () => {
      if (cancelled) return;
      createPeeps();
      if (!allPeeps.length) return;
      initialized = true;
      resize();
      gsap.ticker.add(render);
    };

    img.onload = init;
    img.src = src;

    const handleResize = () => {
      if (initialized) resize();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelled = true;
      img.onload = null;
      window.removeEventListener("resize", handleResize);
      gsap.ticker.remove(render);
      crowd.forEach((peep) => {
        if (peep.walk) peep.walk.kill();
      });
    };
  }, [src, rows, cols]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className ? "crowd-canvas " + className : "crowd-canvas"}
    />
  );
};

const Skiper39 = () => {
  return (
    <div className="skiper39-stage">
      <div className="skiper39-label">
        <span>Crowd Canvas</span>
      </div>
      <div className="skiper39-canvas-wrap">
        <CrowdCanvas src={DEFAULT_CROWD_SPRITE} rows={15} cols={7} />
      </div>
    </div>
  );
};

export { CrowdCanvas, Skiper39 };
export default Skiper39;

/**
 * Skiper 39 Canvas_Landing_004 — React + Canvas
 * Inspired by and adapted from https://codepen.io/zadvorsky/pen/xxwbBQV
 * illustration by https://www.openpeeps.com/
 * We respect the original creators. This is an inspired rebuild with our own taste and does not claim any ownership.
 * These animations aren't associated with the codepen.io. They're independent recreations meant to study interaction design.
 *
 * License & Usage:
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 *
 * Author: @gurvinder-singh02
 * Website: https://gxuri.me
 * Twitter: https://x.com/Gur__vi
 */
