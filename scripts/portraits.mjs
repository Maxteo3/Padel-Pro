// Bake a small local portrait for each athlete using the actual meshes from the game.
// Run on a local Vite dev server in a browser. No images are downloaded.
import * as T from 'three';
import {buildRig} from '../src/game/players/rig';
import {ROSTER} from '../src/game/players/roster';
export function portraits(){
  const gl=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  gl.toneMapping=T.ACESFilmicToneMapping;
  gl.setSize(192,192);
  const camera=new T.OrthographicCamera(-.266,.266,.266,-.266,.01,10);
  camera.position.set(0,.632,2);camera.lookAt(0,.632,0);
  const scene=new T.Scene();
  const light=new T.DirectionalLight('#fff0e8',2.3);light.position.set(-1,2,3);
  const rim=new T.DirectionalLight('#bbddff',4);rim.position.set(2,2,-3);
  scene.add(light,rim,new T.HemisphereLight('#ffffff','#bdccff',1.56));
  const result={};
  for(const p of Object.values(ROSTER)){
    const rig=buildRig(p);
    rig.root.scale.setScalar(1);
    rig.root.rotation.y=-.36;rig.head.rotation.y=.19;
    scene.add(rig.root);gl.render(scene,camera);
    result[p.id]=gl.domElement.toDataURL('image/webp',.93);
    scene.remove(rig.root);rig.dispose();
  }
  gl.dispose();return result;
}
