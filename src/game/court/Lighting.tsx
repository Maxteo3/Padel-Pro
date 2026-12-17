// Warm key, cool fill and a light from the stands. Only the key casts shadows.
export function Lighting() {
  return (
    <>
      <hemisphereLight args={['#e3eeff', '#96b0d8', 1.29]} />
      <directionalLight
        position={[-9, 17, 7]}
        color="#fff3e1"
        intensity={2.22}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={42}
        shadow-normalBias={0.016}
        shadow-bias={-0.00022}
      />
      <directionalLight position={[4, 6, -6]} intensity={1.19} color="#cee5ff" />
    </>
  );
}
