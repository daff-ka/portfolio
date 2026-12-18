/* Popiersie – obiekt sekcji 2 w v4 ("Jedna osoba": bohater działający w pojedynkę).
   ZAŚLEPKA ROBOCZA: models/bust/roman-bust.glb to skan "Bust of a Roman at The Louvre"
   (Scan The World, licencja CC BY-NC-SA 4.0 – bez użytku komercyjnego). Przed publikacją
   podmienić na model z licencją pozwalającą na użycie w portfolio (np. CC0 albo CC BY z podpisem).

   Model jest wczytywany asynchronicznie, ustawiany pionowo i skalowany do zadanej wysokości;
   materiał: ciemny kamień, oświetlony czerwienią lasera z boku i od dołu. */

import * as THREE from 'three';

export function createBust(loader, { url = 'models/bust/roman-bust.glb', height = 10, yaw = 0 } = {}) {
    const group = new THREE.Group();
    const pivot = new THREE.Group();   // obraca się powoli (dryf), model w środku jest wyśrodkowany
    group.add(pivot);

    // światło: czerwień od dołu z tyłu (poświata) i z boku (krawędź lasera)
    const under = new THREE.PointLight(0xff2a1a, 220, height * 3, 2);
    under.position.set(-height * 0.3, -height * 0.2, -height * 0.45);
    const side = new THREE.PointLight(0xff3a26, 160, height * 2.6, 2);
    side.position.set(height * 0.55, height * 0.45, height * 0.35);
    const fill = new THREE.PointLight(0xffd8c8, 18, height * 3, 2); // odrobina chłodnego wypełnienia, żeby było widać rzeźbę
    fill.position.set(-height * 0.2, height * 0.7, height * 0.8);
    group.add(under, side, fill);

    loader.loadAsync(url).then((gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const k = height / size.y;
        model.scale.setScalar(k);
        box.setFromObject(model);
        const c = box.getCenter(new THREE.Vector3());
        model.position.set(-c.x, -box.min.y, -c.z); // podstawa na y = 0
        model.rotation.y = yaw;
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            const old = o.material;
            // kamień: zachowujemy fakturę ze skanu (jeśli jest), ale przyciemniamy i matowimy
            o.material = new THREE.MeshStandardMaterial({
                map: old && old.map ? old.map : null,
                normalMap: old && old.normalMap ? old.normalMap : null,
                color: 0x8a8278,
                roughness: 0.88,
                metalness: 0,
                envMapIntensity: 0.6,
            });
        });
        pivot.add(model);
    }).catch((e) => console.warn('popiersie nie wczytane:', e));

    return {
        group,
        update(t) {
            // bardzo powolne kołysanie – rzeźba "dryfuje" w wodzie, ale wciąż patrzy w stronę kamery
            pivot.rotation.y = Math.sin(t * 0.18) * 0.18;
            pivot.position.y = Math.sin(t * 0.5) * 0.08;
        },
    };
}
