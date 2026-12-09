# Hero Section — CSS Depth Tunnel

**Status: Approved, replacing the earlier Three.js camera/LCD design.** The former interactive DSLR, LCD photo emergence, and persistent WebGL camera story are superseded by the owner-approved homepage redesign. They are historical design context, not implementation requirements.

The hero retains the current headline, subtitle, brand mark, story cue, and “Scroll to explore” link. Four existing featured photographs sit at different depths in a CSS 3D scene. A GSAP ScrollTrigger timeline moves the viewer forward through the frames as the hero scrolls. Each frame passes like a physical print, while the text stays legible above the image layer.

A CSS viewfinder with corner brackets and a subtle LCD-like border keeps the camera identity without WebGL. The dark palette, warm gold accent, type, and spacing follow the existing public site. Photography remains the focus; movement is calm and does not block scrolling.

On mobile, depth and travel are reduced. For `prefers-reduced-motion`, show a static featured photograph and avoid scroll-driven movement. Preserve meaningful image alt text, a working skip link, keyboard access, visible focus, and stable image dimensions.
