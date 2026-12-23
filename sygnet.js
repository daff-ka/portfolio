/* Znak (gwiazda z logo) jako bryła 3D z monolitycznej czerni – obiekt sekcji 2 w v4.
   Kształt brany wprost z logo (ta sama ścieżka SVG co w img/logo.svg, bez koła),
   wyciągnięty w głąb z fazowaną krawędzią. Ciemny, błyszczący materiał: widać go
   dzięki odbiciom i dwóm światłom – zielonej poświacie z dołu i czerwieni lasera z boku. */

import * as THREE from 'three';

const STAR_PATH = 'M975.528 514.644C979.377 486.125 1020.62 486.125 1024.47 514.644L1062.18 794.101C1064.72 812.867 1086.56 821.915 1101.62 810.437L1325.9 639.5C1348.78 622.055 1377.95 651.218 1360.5 674.105L1189.56 898.379C1178.09 913.44 1187.13 935.284 1205.9 937.817L1485.36 975.533C1513.88 979.382 1513.88 1020.62 1485.36 1024.47L1205.9 1062.18C1187.13 1064.71 1178.09 1086.57 1189.56 1101.62L1360.5 1325.89C1377.95 1348.79 1348.78 1377.94 1325.9 1360.51L1101.62 1189.57C1086.56 1178.09 1064.72 1187.13 1062.18 1205.9L1024.47 1485.36C1020.62 1513.88 979.377 1513.88 975.528 1485.36L937.812 1205.9C935.28 1187.13 913.436 1178.09 898.376 1189.57L674.101 1360.51C651.213 1377.94 622.052 1348.79 639.496 1325.89L810.433 1101.62C821.911 1086.57 812.864 1064.71 794.098 1062.18L514.64 1024.47C486.122 1020.62 486.122 979.382 514.64 975.533L794.098 937.817C812.864 935.284 821.911 913.44 810.433 898.379L639.496 674.105C622.052 651.218 651.213 622.056 674.101 639.5L898.376 810.437C913.436 821.915 935.28 812.867 937.812 794.101L975.528 514.644Z';

/* Ścieżka gwiazdy ma tylko polecenia M, C, L i Z (współrzędne bezwzględne), więc wystarcza
   prosty parser – pełny SVGLoader z Three.js to ok. 1,3 s pracy procesora na słabym telefonie. */
function starShape(d) {
    const shape = new THREE.Shape();
    const re = /([MCLZ])([^MCLZ]*)/g;
    let m;
    while ((m = re.exec(d))) {
        const n = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
        if (m[1] === 'M') shape.moveTo(n[0], n[1]);
        else if (m[1] === 'L') shape.lineTo(n[0], n[1]);
        else if (m[1] === 'C') shape.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
    }
    return shape;
}

/* size: rozpiętość gwiazdy w jednostkach sceny */
export function createSygnet({ size = 7 } = {}) {
    const shapes = [starShape(STAR_PATH)];
    const k = size / 1000; // gwiazda w SVG ma ok. 1000 jednostek rozpiętości
    const depth = 110;
    const geo = new THREE.ExtrudeGeometry(shapes, {
        // gruba, zaokrąglona faza – to na niej szkło łapie światło i tęczowe przebłyski
        depth, bevelEnabled: true, bevelThickness: 42, bevelSize: 13, bevelSegments: 10, curveSegments: 24,
    });
    geo.translate(-1000, -1000, -depth / 2);
    // SVG ma oś Y w dół: odwracamy Y, ale też Z – dwie ujemne osie zachowują "prawoskrętność",
    // więc ściany nie wywracają się na lewą stronę (przy jednej ujemnej osi normalne wskazywały
    // do środka i przy obrocie było widać tylne ścianki – stąd dziwny wygląd)
    geo.scale(k, -k, -k);

    // monolityczna czerń: lity, ciemny kamień o lekkim połysku (jak obsydian) – światło tylko
    // na zaokrąglonych krawędziach, żadnej przezroczystości ani tęczy
    const mat = new THREE.MeshPhysicalMaterial({
        color: 0x060606,
        metalness: 0.1,
        roughness: 0.3,
        clearcoat: 0.6,
        clearcoatRoughness: 0.15,
        envMapIntensity: 0.35,   // odbicia tylko jako delikatny połysk – bryła ma pozostać czarna
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;

    const group = new THREE.Group();
    group.add(mesh);

    // czerwona poświata od dołu i z tyłu – ta sama co w sekcji 1
    const green = new THREE.PointLight(0xff2a1a, 220, size * 5, 2);
    green.position.set(-size * 0.3, -size * 0.55, -size * 0.4);
    // czerwień lasera z boku – łapie krawędzie fazy
    const red = new THREE.PointLight(0xff3a26, 140, size * 4, 2);
    red.position.set(size * 0.7, size * 0.2, size * 0.5);
    group.add(green, red);

    return {
        group,
        mesh,
        update(t) {
            // powolny dryf: obrót wokół pionu i lekkie unoszenie, jak w wodzie
            // kołysanie zamiast pełnego obrotu – znak zawsze zwrócony przodem do kamery
            mesh.rotation.y = Math.sin(t * 0.25) * 0.42;
            mesh.rotation.x = Math.sin(t * 0.31) * 0.1;
            mesh.rotation.z = Math.sin(t * 0.17) * 0.05;
            mesh.position.y = Math.sin(t * 0.6) * size * 0.04;
        },
    };
}
