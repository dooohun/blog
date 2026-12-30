---
title: "OrbitControls의 수학적 원리와 구현"
meta_title: ""
description: "three.js OrbitControls가 구면좌표와 외적으로 카메라의 위치와 방향을 구하는 과정을 예시 값으로 계산하고, 같은 원리로 회전과 줌을 구현한 기록."
date: 2026-12-28T09:00:00Z
categories: ["학습"]
tags: ["three.js", "JavaScript", "선형대수"]
draft: false
---

three.js에서 마우스로 카메라를 회전할 때는 보통 `OrbitControls`를 사용한다. 코드 한 줄로 쓸 수 있지만 내부에서는 벡터의 뺄셈, 구면좌표 변환, 외적 계산이 이루어진다. 이 글은 예시 값으로 계산 과정을 정리하고, 같은 원리로 회전과 줌을 구현한 내용이다.

회전하는 동안 카메라는 중심점과 일정한 거리를 유지하고, 항상 중심점을 향한다. **즉, 카메라는 중심점을 중심으로 하는 구의 표면을 따라 이동한다.** 계산은 카메라의 위치를 구하는 과정과 방향을 구하는 과정으로 나뉜다.

코드와 수식은 three.js 0.188.0 기준이다.

## 카메라 위치 계산

중심점 T는 (0, 0, 0), 카메라 P는 (0, 0, 5)에 있고 화면 높이는 800px이다. 마우스를 오른쪽으로 100px, 아래로 100px 드래그한 경우를 계산한다.

### 1. 중심점 기준 벡터

$$
v = P - T = (0, 0, 5)
$$

카메라 위치에서 중심점을 빼면 중심점을 원점으로 삼은 좌표가 나온다. 중심점의 위치와 관계없이 이후 계산은 같다.

### 2. 구면좌표 변환

$$
r = |v| = 5, \qquad \theta = \operatorname{atan2}(x, z) = 0^\circ, \qquad \varphi = \arccos\frac{y}{r} = 90^\circ
$$

구면좌표는 위치를 거리 r과 두 각도 θ, φ로 나타내는 방식이다. θ는 수평 방향 각도, φ는 y축과 이루는 각도다. 좌우로 드래그하면 θ만, 상하로 드래그하면 φ만 바뀌므로 회전을 각도의 덧셈과 뺄셈으로 계산할 수 있다.

![구 표면을 따라 이동하는 카메라와 각도 θ, φ](../../assets/posts/orbitcontrols-math/orbit-sphere.png)

θ는 z축을 기준으로 수평면에서 재고, φ는 y축을 기준으로 잰다. 각도가 잘 보이도록 그림의 카메라 위치는 예시와 다르게 잡았다.

### 3. 마우스 이동량의 각도 변환

OrbitControls는 화면 높이만큼의 드래그를 360° 회전으로 계산한다. 화면 높이가 800px이면 100px은 45°다.

$$
\Delta = 2\pi \cdot \frac{100}{800} = 45^\circ, \qquad \theta' = 0^\circ - 45^\circ = -45^\circ, \qquad \varphi' = 90^\circ - 45^\circ = 45^\circ
$$

마우스를 오른쪽으로 끌면 카메라는 왼쪽으로 이동하고, 화면 속 물체는 마우스를 따라 도는 것처럼 보인다. 각도를 더하지 않고 빼는 이유다.

바뀐 각도를 다시 벡터로 변환하고 중심점을 더하면 새로운 카메라 위치 P'가 나온다.

$$
P' = T + r\,(\sin\varphi'\sin\theta',\ \cos\varphi',\ \sin\varphi'\cos\theta') = (-2.5,\ 3.536,\ 2.5)
$$

회전해도 중심점과의 거리는 그대로다. 벡터의 길이를 전개하면 각도 항이 모두 없어지고 r만 남는다.

$$
|v'|^2 = r^2\sin^2\varphi\,(\sin^2\theta + \cos^2\theta) + r^2\cos^2\varphi = r^2
$$

## 카메라 방향 계산

위치만 바꾸면 카메라가 보는 방향은 그대로다. 카메라가 중심점을 향하게 하려면 오른쪽(X), 위쪽(Y), 뒤쪽(Z)의 세 축을 새로 구해야 한다. three.js에서는 `lookAt` 함수가 이 계산을 처리한다.

세 축을 구할 때는 정규화와 외적을 사용한다.

- **정규화**는 벡터를 자신의 길이로 나누는 계산이다. 방향은 그대로이고 길이는 1이 된다.
- **외적**은 두 벡터에 모두 수직인 벡터를 구하는 계산이다. 두 벡터가 이루는 평면에 수직인 방향이 나온다.

### 4. Z축 계산

$$
Z = \operatorname{normalize}(P' - T) = (-0.5,\ 0.707,\ 0.5)
$$

three.js의 카메라는 −Z 방향을 본다. 따라서 Z축은 중심점에서 카메라로 향하는 방향, 즉 카메라의 뒤쪽이다.

### 5. X축 계산

$$
X = \operatorname{normalize}(up \times Z) = \operatorname{normalize}(0.5,\ 0,\ 0.5) = (0.707,\ 0,\ 0.707)
$$

up은 위쪽의 기준이 되는 벡터로, 기본값은 (0, 1, 0)이다. X축은 up과 수직이므로 y 성분이 항상 0이다. 카메라가 회전해도 화면의 수평이 기울지 않는 이유다.

### 6. Y축 계산

$$
Y = Z \times X = (0.5,\ 0.707,\ -0.5)
$$

Z축과 X축은 길이가 1이고 서로 수직이므로 Y축의 길이도 1이다. 따로 정규화하지 않아도 된다.

### 극점 문제

카메라가 중심점 바로 위나 아래에 있으면 up과 Z축이 평행하다. 평행한 두 벡터의 외적은 0이므로 X축을 구할 수 없다. 그래서 φ가 0이나 π가 되지 않도록 범위를 제한한다.

### 계산 과정 시각화

오른쪽 화면을 드래그하면 왼쪽 그림에서 카메라가 구 표면을 따라 이동한다. 번호를 누르면 각 단계의 벡터와 계산값을 볼 수 있다. 처음 값은 앞의 예시와 같다.

<iframe class="demo-frame" src="/blog/demos/orbit-controls.html" title="OrbitControls 계산 과정 시각화" loading="lazy"></iframe>

(위 시각화 코드는 Claude가 작성했다.)

## 뷰 행렬

앞에서 구한 세 축은 물체의 좌표를 카메라 기준 좌표로 바꿀 때 사용한다. 카메라에서 점 Q로 향하는 벡터 d = Q − P'를 각 축과 내적하면 축 방향의 거리가 나온다. 뷰 행렬은 이 세 번의 내적을 하나로 묶은 행렬이다.

$$
V = \begin{pmatrix} X_x & X_y & X_z & -P' \cdot X \\ Y_x & Y_y & Y_z & -P' \cdot Y \\ Z_x & Z_y & Z_z & -P' \cdot Z \\ 0 & 0 & 0 & 1 \end{pmatrix}
$$

점 Q = (1, 0, 0)에 뷰 행렬을 곱하면 (0.707, 0.5, −5.5)이다. 카메라 기준으로 오른쪽 0.707, 위쪽 0.5, 앞쪽 5.5만큼 떨어진 위치이다. 중심점 T는 (0, 0, −5)로 변환되므로 항상 화면 중앙에 표시된다.

카메라의 위치와 축은 카메라가 움직일 때 한 번만 계산하고, 물체의 각 점에는 완성된 행렬을 곱한다. three.js의 뷰 행렬은 `camera.matrixWorldInverse`에 저장된다.

## 회전과 줌 구현

앞의 여섯 단계를 코드로 옮겼다. 이벤트 핸들러에서 마우스 변화량을 저장하고, `update()`에서 카메라에 반영한다.

### MiniOrbitControls.js

```js
import * as THREE from "three";

const EPS = 1e-6;

export class MiniOrbitControls {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.target = new THREE.Vector3();
    this.dTheta = 0;
    this.dPhi = 0;
    this.scale = 1;

    // 재사용할 임시 객체
    this.v = new THREE.Vector3();
    this.x = new THREE.Vector3();
    this.y = new THREE.Vector3();
    this.z = new THREE.Vector3();
    this.m = new THREE.Matrix4();

    domElement.style.touchAction = "none";
    domElement.addEventListener("pointerdown", this.onPointerDown);
    domElement.addEventListener("pointermove", this.onPointerMove);
    domElement.addEventListener("wheel", this.onWheel, { passive: false });
    this.update();
  }

  onPointerDown = (e) => {
    this.domElement.setPointerCapture(e.pointerId);
    this.prevX = e.clientX;
    this.prevY = e.clientY;
  };

  onPointerMove = (e) => {
    if (!this.domElement.hasPointerCapture(e.pointerId)) return;
    this.rotate(e.clientX - this.prevX, e.clientY - this.prevY);
    this.prevX = e.clientX;
    this.prevY = e.clientY;
  };

  onWheel = (e) => {
    e.preventDefault();
    this.scale *= Math.pow(0.95, -e.deltaY * 0.01);
    this.update();
  };

  // 픽셀 이동량의 각도 변환
  rotate(dx, dy) {
    const h = this.domElement.clientHeight;
    this.dTheta -= (2 * Math.PI * dx) / h;
    this.dPhi -= (2 * Math.PI * dy) / h;
    this.update();
  }

  update() {
    const { camera, target, v } = this;

    // 1. v = P - T
    v.subVectors(camera.position, target);

    // 2. 구면좌표 변환
    let r = v.length();
    let theta = Math.atan2(v.x, v.z);
    let phi = Math.acos(THREE.MathUtils.clamp(v.y / r, -1, 1));

    // 3. 변화량 적용과 극점 제한
    theta += this.dTheta;
    phi = THREE.MathUtils.clamp(phi + this.dPhi, EPS, Math.PI - EPS);
    r *= this.scale;
    this.dTheta = 0;
    this.dPhi = 0;
    this.scale = 1;

    // 새 위치 계산 (P' = T + v')
    v.set(
      r * Math.sin(phi) * Math.sin(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.cos(theta),
    );
    camera.position.copy(target).add(v);

    this.lookAtTarget();
  }

  lookAtTarget() {
    const { camera, target, x, y, z, m } = this;
    z.subVectors(camera.position, target).normalize(); // 4. Z
    x.crossVectors(camera.up, z).normalize(); // 5. X = up × Z
    y.crossVectors(z, x); // 6. Y = Z × X
    m.makeBasis(x, y, z);
    camera.quaternion.setFromRotationMatrix(m);
  }

  dispose() {
    this.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.domElement.removeEventListener("wheel", this.onWheel);
  }
}
```

`lookAtTarget()`은 외적 계산을 보여주려고 풀어 쓴 코드로, `camera.lookAt(target)`으로 대체할 수 있다. `makeBasis`는 세 축을 열로 배치한 회전 행렬을 만든다. three.js는 회전을 쿼터니언으로 저장하므로 마지막에 행렬을 쿼터니언으로 변환한다.

### main.js

```js
import * as THREE from "three";
import { MiniOrbitControls } from "./MiniOrbitControls.js";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.AxesHelper(2));
scene.add(
  new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial()),
);

const camera = new THREE.PerspectiveCamera(
  50,
  innerWidth / innerHeight,
  0.1,
  100,
);
camera.position.set(0, 0, 5);

const controls = new MiniOrbitControls(camera, renderer.domElement);
renderer.setAnimationLoop(() => renderer.render(scene, camera));
```

높이 800px 화면에서 오른쪽으로 100px, 아래로 100px 드래그하면 `camera.position`은 (−2.5, 3.536, 2.5)이다. 앞의 계산 결과와 같다.

## 원본과의 비교

원근 카메라를 사용하고 감쇠를 끈 상태에서 무작위 회전과 줌을 1만 번 적용해 `OrbitControls`와 비교했다. 카메라 위치는 같았고, 방향의 차이는 부동소수점 오차 수준이었다.

이번 구현에서 제외한 원본의 주요 기능은 다음과 같다.

| 기능             | 계산 방법                                     |
| ---------------- | --------------------------------------------- |
| 이동(pan)        | 카메라와 중심점을 X축, Y축 방향으로 함께 이동 |
| 감쇠(damping)    | 남은 변화량을 일정 비율씩 나누어 적용         |
| 각도와 거리 제한 | θ, φ, r의 최솟값과 최댓값 지정                |
| 커서 기준 줌     | 커서를 지나는 직선 방향으로 카메라 이동       |
| up 방향 변경     | 쿼터니언으로 up을 Y축에 맞춰 계산한 뒤 역변환 |

각 단계에 해당하는 원본 코드는 다음과 같다.

- [OrbitControls.js의 update()](https://github.com/mrdoob/three.js/blob/r188/examples/jsm/controls/OrbitControls.js#L699): 1\~3단계
- [Spherical.js](https://github.com/mrdoob/three.js/blob/r188/src/math/Spherical.js#L117-L127): 구면좌표 변환
- [Matrix4.js의 lookAt()](https://github.com/mrdoob/three.js/blob/r188/src/math/Matrix4.js#L485-L530): 4\~6단계
- [Camera.js](https://github.com/mrdoob/three.js/blob/r188/src/cameras/Camera.js#L112-L126): 뷰 행렬

## 마무리

`OrbitControls`의 회전은 구면좌표로 카메라 위치를 구하고, 두 번의 외적으로 방향을 구하는 계산이다. 이동과 감쇠도 같은 벡터 계산을 바탕으로 추가할 수 있다.
