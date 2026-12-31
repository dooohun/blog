---
title: "Three.js의 메시와 재질"
meta_title: ""
description: "정점과 삼각형으로 물체의 모양을 만들고, 외적으로 법선을 구하고, 재질에 따라 표면이 다르게 보이는 과정을 정리한 기록."
date: 2026-12-31T09:00:00Z
categories: ["학습"]
tags: ["three.js", "React Three Fiber", "선형대수"]
draft: false
---

[앞선 글](/blog/posts/threejs-camera-projection)에서는 물체가 화면의 어디에 그려지는지 계산했다. 이번에는 그 물체가 무엇으로 이루어져 있는지 정리한다. Three.js에서 화면에 그리는 물체는 보통 `Mesh`이고, 모양을 정하는 geometry와 표면을 정하는 material로 나뉜다.

```tsx
<mesh>
  <boxGeometry args={[2, 1, 2]} />
  <meshStandardMaterial color="brown" />
</mesh>
```

## 정점과 삼각형

geometry는 "직사각형 상판"이라는 모양을 그대로 저장하지 않는다. 꼭짓점의 좌표와, 어떤 꼭짓점 세 개를 이어 삼각형을 만드는지를 저장한다. 이 꼭짓점을 **정점(vertex)**, 삼각형을 **면(face)** 이라고 한다.

직사각형은 대각선으로 한 번 자르면 삼각형 두 개가 된다. 정점은 네 개고, 두 삼각형이 A와 C를 함께 쓴다.

![상판의 정점 네 개와 식탁 모델을 이루는 삼각형](../../assets/posts/threejs-mesh-material/mesh.png)

```js
const geometry = new THREE.BufferGeometry();

// A, B, C, D
const positions = [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1];
geometry.setAttribute(
  "position",
  new THREE.Float32BufferAttribute(positions, 3),
);

// A-B-C, A-C-D
geometry.setIndex([0, 1, 2, 0, 2, 3]);
```

정점의 좌표는 로컬 좌표다. 그래서 식탁을 옮기거나 돌려도 geometry의 값은 바뀌지 않는다. 오른쪽 식탁 모델도 정점 200개와 삼각형 196개로 이루어져 있다.

사각형 대신 삼각형을 쓰는 이유는 점 세 개가 항상 한 평면 위에 있기 때문이다. 점이 네 개면 하나가 평면에서 벗어날 수 있다. 다리가 네 개인 의자는 다리 길이가 조금만 달라도 흔들리지만, 세 개인 의자는 흔들리지 않는 것과 같다.

## 면의 방향과 법선

상자를 모두 같은 갈색으로 칠하면 모서리가 구분되지 않아 납작해 보인다. 상자가 입체로 보이는 것은 면마다 밝기가 다르기 때문이다. 전등이 위에 있으면 전등을 마주 보는 윗면은 밝고 옆면은 어둡다.

밝기를 계산하려면 면이 어느 쪽을 보는지 알아야 한다. 이 방향을 나타내는 벡터가 **법선(normal)** 이다. 면에 수직이고 물체의 바깥쪽을 향하며, 방향만 필요하므로 길이는 1로 맞춘다. 상자의 윗면은 (0, 1, 0), 바닥 면은 (0, −1, 0)이다.

![상자의 면마다 있는 법선과 꼭짓점 하나에 필요한 법선 세 개](../../assets/posts/threejs-mesh-material/normal.png)

Three.js는 법선을 정점마다 하나씩 저장한다. 그런데 상자의 꼭짓점에서는 면 세 개가 만나므로 법선도 세 개가 필요하다. 그래서 같은 자리에 정점을 세 개 두고 법선을 따로 저장한다. 상자의 꼭짓점은 8개지만 `BoxGeometry`의 정점은 8 × 3 = 24개다.

## 외적을 이용한 법선 계산

비스듬한 삼각형의 법선은 정점의 좌표로 계산한다. [외적](/blog/posts/orbitcontrols-math)은 두 벡터에 모두 수직인 벡터를 구하는 계산이므로, 삼각형의 두 변을 외적하면 면에 수직인 방향이 나온다.

앞의 상판에서 A는 (−1, 0, 1), B는 (1, 0, 1), C는 (1, 0, −1)이다. 먼저 A에서 출발하는 두 변을 구한다.

$$
\overrightarrow{AB} = B - A = (2, 0, 0), \qquad \overrightarrow{AC} = C - A = (2, 0, -2)
$$

두 변을 외적하고 길이를 1로 맞춘다.

$$
\overrightarrow{AB} \times \overrightarrow{AC} = (0, 4, 0), \qquad n = \frac{(0, 4, 0)}{4} = (0, 1, 0)
$$

위쪽을 향하는 상판의 법선이 나왔다. 순서를 바꿔 AC × AB를 계산하면 (0, −4, 0)이 되어 반대쪽인 아래를 향한다. 따라서 정점을 적는 순서도 중요하다. 바깥에서 볼 때 반시계 방향으로 적어야 법선이 바깥을 향한다.

`computeVertexNormals()`를 호출하면 Three.js가 모든 정점의 법선을 계산한다. 여러 삼각형이 함께 쓰는 정점에는 각 면의 법선을 더한 방향을 저장한다. `BoxGeometry`처럼 제공되는 도형에는 법선이 이미 들어 있다.

## 법선과 부드러운 표면

삼각형은 평평하므로 컵의 둥근 옆면도 실제로는 평평한 조각을 이어 붙인 것이다. 이웃한 조각이 만나는 정점에 법선을 어떻게 저장하느냐에 따라 표면이 다르게 보인다.

![옆면의 조각 수와 법선에 따른 원기둥 비교](../../assets/posts/threejs-mesh-material/shading.png)

- **flat shading**: 조각마다 법선이 따로 있다. 조각의 경계에서 밝기가 끊겨 모서리가 보인다.
- **smooth shading**: 이웃한 조각이 법선을 공유한다. GPU가 정점 사이의 법선을 섞어서 쓰므로 밝기가 부드럽게 이어진다.

왼쪽과 가운데 원기둥은 정점의 위치가 같고 법선만 다르다. 가운데는 옆면이 둥글어 보이지만 테두리는 여전히 팔각형이다. 법선은 밝기에만 영향을 주고 모양은 바꾸지 않는다. 테두리까지 둥글게 하려면 오른쪽처럼 조각 수를 늘려야 한다.

`CylinderGeometry`는 옆면끼리는 법선을 공유하고, 각져 보여야 하는 옆면과 윗면 사이에서는 정점을 나눈다. 재질에 `flatShading: true`를 넣으면 왼쪽처럼 그려진다.

## 앞면과 뒷면

삼각형에는 앞뒤가 있다. 카메라에서 볼 때 정점이 반시계 방향으로 놓이면 앞면, 시계 방향이면 뒷면이다. 재질의 `side`로 어느 면을 그릴지 정한다.

| 값           | 그리는 면     | 쓰는 곳                   |
| ------------ | ------------- | ------------------------- |
| `FrontSide`  | 앞면 (기본값) | 상자나 컵처럼 닫힌 물체   |
| `BackSide`   | 뒷면          | 안에서 바라보는 구나 상자 |
| `DoubleSide` | 앞면과 뒷면   | 종이나 천처럼 얇은 물체   |

닫힌 물체의 뒷면은 앞면에 가려 어차피 보이지 않는다. 기본값에서 뒷면을 그리지 않는 것은 그만큼 계산을 줄이기 위해서다.

## 빛을 계산하는 재질

material은 빛을 받은 표면이 어떤 색으로 보일지 정한다. `MeshBasicMaterial`은 빛을 계산하지 않고 정한 색을 그대로 칠한다. `MeshStandardMaterial`은 법선과 빛의 방향으로 밝기를 계산한다.

![재질과 roughness, metalness에 따른 구의 비교](../../assets/posts/threejs-mesh-material/material.png)

네 구는 모양과 색이 같다. `MeshBasicMaterial`을 쓴 구는 명암이 없어 원처럼 보인다. `MeshStandardMaterial`에서는 두 값으로 표면의 성질을 정한다.

- **roughness**: 표면의 거칠기다. 1이면 빛이 사방으로 퍼져 무광으로 보이고, 0에 가까울수록 주변이 또렷하게 비친다.
- **metalness**: 금속인지 정하는 값이다. 금속은 1, 나무나 플라스틱은 0으로 둔다. 금속은 주변을 자기 색으로 물들여 비춘다.

기본값은 roughness가 1, metalness가 0이다. 값을 하나로 정하면 표면 전체가 똑같아 보이므로, 위치마다 다른 값을 줄 때는 이미지인 **텍스처**를 입힌다.

![텍스처를 더할 때 달라지는 식탁 상판](../../assets/posts/threejs-mesh-material/texture.png)

식탁 모델에는 색상, 거칠기와 금속성, 법선을 담은 텍스처가 한 장씩 들어 있다. 색상만 입히면 나뭇결이 보이지만 표면은 매끈한 인쇄물 같다. 나머지를 더하면 빛이 고르지 않게 반사되고 판자 사이의 홈이 드러난다. **법선 맵**은 위치마다 법선을 조금씩 기울여 요철이 있는 것처럼 보이게 한다. 이때도 모양은 바뀌지 않으므로 삼각형은 196개 그대로다.

## 360° 방 사진에 적용

앞선 글에서 방 사진은 반지름 50m의 구 안쪽에 붙어 있다고 했다. 코드는 다음과 같다.

```tsx
<mesh position-y={cameraHeight} scale={[1, 1, -1]}>
  <sphereGeometry args={[50, 64, 32]} />
  <meshBasicMaterial
    map={texture}
    side={BackSide}
    toneMapped={false}
    depthWrite={false}
  />
</mesh>
```

구의 앞면은 바깥쪽이고 카메라는 구의 중심에 있다. 카메라에는 뒷면만 보이므로 기본값인 `FrontSide`로 두면 아무것도 그려지지 않는다.

![구의 바깥과 중심에서 본 FrontSide와 BackSide](../../assets/posts/threejs-mesh-material/side.png)

바깥에서 `BackSide`를 보면 가까운 쪽은 그려지지 않고, 건너편의 안쪽 면이 보인다. `scale`의 z가 −1인 것은 안에서 볼 때 좌우가 뒤집히는 사진을 바로잡기 위해서다.

재질은 `MeshBasicMaterial`이다. 사진에는 방의 빛과 그림자가 이미 찍혀 있어서 빛을 다시 계산하면 밝기가 달라진다. 반대로 식탁은 방의 빛을 받아야 하므로 `MeshStandardMaterial`을 쓴다.

## 마무리

geometry는 정점과 삼각형으로 모양을 정하고, 법선은 면이 보는 방향을 알려 준다. material은 그 법선과 빛으로 표면의 색을 계산한다. 법선을 바꾸면 밝기가 달라지지만 모양은 그대로다.

## 참고 자료

- [three.js 문서, BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html): 정점, 인덱스, 법선의 저장 방식
- [three.js 문서, MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html): roughness, metalness와 텍스처
- [three.js 매뉴얼, Materials](https://threejs.org/manual/pages/materials.html): 재질의 종류와 `flatShading`, `side`
- [Poly Haven, Small Empty Room 1](https://polyhaven.com/a/small_empty_room_1): 360° 방 사진 (CC0)
- [Poly Haven, Wooden Table 02](https://polyhaven.com/a/wooden_table_02): 식탁 3D 모델 (CC0)
