import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from "three";
const SKY = 11126494;
const SHADOW_REACH = 70;
const SUN_OFFSET = new Vector3(60, 120, 40);
function createView(container) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  container.appendChild(renderer.domElement);
  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 80, 320);
  scene.add(new HemisphereLight(14675711, 4866616, 1.2));
  const sun = new DirectionalLight(16773596, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -SHADOW_REACH;
  sun.shadow.camera.right = SHADOW_REACH;
  sun.shadow.camera.top = SHADOW_REACH;
  sun.shadow.camera.bottom = -SHADOW_REACH;
  sun.shadow.camera.far = 300;
  sun.shadow.bias = -5e-4;
  scene.add(sun, sun.target);
  const camera = new PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  return {
    renderer,
    scene,
    camera,
    followWithShadows(target) {
      sun.target.position.copy(target.position);
      sun.position.copy(target.position).add(SUN_OFFSET);
    },
    render() {
      renderer.render(scene, camera);
    }
  };
}
export {
  createView
};
