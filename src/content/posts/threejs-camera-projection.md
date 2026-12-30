---
title: "Three.js의 카메라와 투영"
meta_title: ""
description: "3D 공간의 컵이 화면의 어느 픽셀에 그려지는지 계산하고, PerspectiveCamera의 fov, aspect, near, far가 하는 일을 정리한 기록."
date: 2026-12-30T09:00:00Z
categories: ["학습"]
tags: ["three.js", "React Three Fiber", "선형대수"]
draft: false
---

[앞선 글](/blog/posts/threejs-coordinates-transform)에서는 물체의 월드 좌표를 구했다. 이번에는 그 물체가 화면의 어디에 그려지는지 계산한다. 이 과정에서 `PerspectiveCamera`에 넣는 네 값 `fov`, `aspect`, `near`, `far`가 각각 무엇을 정하는지 정리하고, `OrthographicCamera`와도 비교한다.

이 글에서 "앞으로 4m, 오른쪽으로 3m"처럼 적은 위치는 모두 카메라를 기준으로 잰 값이다. 월드 좌표를 카메라 기준 좌표로 바꾸는 계산은 앞선 글의 `worldToLocal()`과 같다. 기준이 방에서 카메라로 바뀔 뿐이다.

## 원근 투영의 원리

창문으로 바깥을 보면서 물체가 보이는 자리의 유리에 점을 찍는다고 생각하면 된다. 눈은 카메라, 유리창은 화면이고, 3D 공간의 점을 유리창의 한 점으로 옮기는 계산이 **투영**이다.

유리창이 카메라에서 앞으로 1m 떨어져 있고, 컵은 앞으로 2m, 오른쪽으로 1m 떨어져 있다. 카메라에서 컵까지 직선을 그으면 유리창은 그 길의 절반에 있다. 오른쪽으로 간 거리도 절반이므로 컵은 유리창의 오른쪽 0.5m에 보인다.

![카메라에서 컵까지 그은 직선과 유리창이 만나는 위치](../../assets/posts/threejs-camera-projection/projection.png)

컵이 앞으로 4m까지 멀어지면 유리창은 4분의 1 지점이 되고, 컵은 0.25m에 보인다. 두 경우 모두 나눗셈 한 번으로 구할 수 있다.

$$
\text{유리창에서의 위치} = \frac{\text{오른쪽 거리}}{\text{앞으로 떨어진 거리}}
$$

앞으로 떨어진 거리를 **깊이**라고 한다. 깊이가 클수록 큰 수로 나누므로 물체는 작아지고 화면 가운데로 모인다. 이렇게 깊이로 나누는 방식이 **원근 투영**이다.

## 시야각과 물체의 크기

`fov`는 카메라가 위아래로 볼 수 있는 각도다. 90°이면 정면에서 위로 45°, 아래로 45°까지 보인다. 45°인 직각삼각형은 두 변의 길이가 같으므로, 2m 앞에서는 위로 2m, 아래로 2m까지 총 4m가 보인다.

깊이가 d인 곳에서 위아래로 보이는 범위는 다음과 같다.

$$
\text{보이는 높이} = 2d\tan\frac{fov}{2}
$$

높이가 1m인 상자를 2m 앞에 놓고, 높이가 800px인 화면에 그리면 상자의 크기는 fov에 따라 달라진다.

| fov     | 2m 앞에서 보이는 높이 | 상자가 차지하는 비율 | 화면에서의 크기 |
| ------- | --------------------- | -------------------- | --------------- |
| 약 53°  | 2m                    | 2분의 1              | 400px           |
| 90°     | 4m                    | 4분의 1              | 200px           |
| 약 127° | 8m                    | 8분의 1              | 100px           |

화면의 크기는 정해져 있으므로 넓게 볼수록 물체는 작아진다. fov를 줄이면 반대로 확대한 것처럼 보인다. 아래 두 화면은 카메라와 식탁을 그대로 두고 fov만 바꾼 결과다.

![같은 자리에서 fov를 35°와 85°로 바꾼 화면](../../assets/posts/threejs-camera-projection/fov.png)

fov는 화면의 크기와 관계없이 우리가 정하는 각도다. 화면 높이가 800px에서 400px로 줄어도 담기는 풍경은 같고, 상자가 차지하는 비율도 4분의 1 그대로다. 픽셀 수만 200px에서 100px로 줄어든다.

## 화면 비율과 좌우 범위

fov는 위아래 범위만 정한다. 좌우 범위는 화면의 너비를 높이로 나눈 `aspect`가 정한다.

$$
\text{보이는 너비} = \text{보이는 높이} \times aspect
$$

fov가 90°일 때 2m 앞에서 보이는 높이는 4m다. 1600 × 800 화면에서는 aspect가 2이므로 좌우로 8m가 보이고, 세로로 긴 400 × 800 화면에서는 aspect가 0.5이므로 2m만 보인다.

![fov는 같고 화면 비율만 다른 두 화면](../../assets/posts/threejs-camera-projection/aspect.png)

위의 두 화면은 fov가 70°로 같다. 위아래로 보이는 범위와 식탁의 크기는 같고, 세로 화면에서는 좌우만 잘린다.

React Three Fiber의 `<Canvas>`는 화면 크기에 맞춰 aspect를 바꿔 준다. Three.js만 사용할 때는 화면 크기가 바뀔 때마다 값을 고치고 `updateProjectionMatrix()`를 호출해야 한다. 그러지 않으면 물체가 찌그러져 보인다.

```js
camera.aspect = width / height;
camera.updateProjectionMatrix();
```

## near와 far의 경계

`near`와 `far`는 그릴 범위의 앞뒤 끝을 정한다. near보다 가깝거나 far보다 먼 부분은 그리지 않는다. 네 값으로 정해지는 공간은 끝이 잘린 피라미드 모양이고, **절두체(frustum)** 라고 부른다.

처음에는 far가 40이면 카메라를 중심으로 반지름 40m인 구가 경계라고 생각하기 쉽다. 실제 경계는 정면 40m 앞에 세운 평평한 벽이다. 직선거리 대신 깊이를 비교하기 때문이다.

![far가 40일 때의 경계와 반지름 40m인 구의 비교](../../assets/posts/threejs-camera-projection/near-far.png)

깊이는 원근 투영의 나눗셈에 쓰려고 이미 구해 둔 값이라 비교가 간단하다. 자른 뒤의 모양도 중요하다. 3D 물체는 삼각형으로 이루어져 있는데, 삼각형을 평면으로 자르면 잘린 면이 직선이라 남은 조각을 다시 삼각형으로 나눌 수 있다. 구로 자르면 잘린 면이 곡선이 되어 삼각형으로 정확히 나타낼 수 없다.

이 계산은 Three.js와 GPU가 나누어 처리한다. Three.js는 절두체를 완전히 벗어난 물체를 GPU에 보내지 않고([프러스텀 컬링](https://unity.com/kr/glossary/frustum-culling)), GPU는 경계에 걸친 삼각형을 잘라낸다([클리핑](https://ko.wikipedia.org/wiki/그래픽스_파이프라인#클리핑)).

near를 아주 작게, far를 아주 크게 잡으면 문제가 생긴다. 깊이를 저장하는 정밀도에는 한계가 있어서, 범위가 지나치게 넓으면 가까이 붙은 두 면의 앞뒤를 구분하지 못하고 화면이 깜빡인다. 이 현상을 z-fighting이라고 한다. near를 너무 작게 잡았을 때 특히 심해진다.

## 화면 좌표 계산

fov가 90°이고 화면은 1200 × 800이다. 컵은 카메라에서 앞으로 4m, 오른쪽으로 3m, 위로 2m 떨어져 있다.

1. **깊이로 나누기**: 유리창에서의 위치는 오른쪽 3 ÷ 4 = 0.75, 위쪽 2 ÷ 4 = 0.5다.
2. **유리창의 끝으로 나누기**: fov가 90°이면 유리창의 위쪽 끝은 1, 오른쪽 끝은 aspect를 곱한 1.5다. 0.75 ÷ 1.5 = 0.5, 0.5 ÷ 1 = 0.5가 된다.
3. **픽셀로 바꾸기**: 화면 가운데는 (600, 400)이다. 가로는 600 + 0.5 × 600 = 900, 세로는 400 − 0.5 × 400 = 200이다.

2번의 결과처럼 화면 가운데를 0, 양 끝을 −1과 1로 나타낸 좌표를 **NDC**(normalized device coordinates)라고 한다. −1보다 작거나 1보다 크면 화면 밖이다. 3번에서 세로만 빼는 이유는 픽셀의 세로 좌표가 화면 위에서 아래로 커지기 때문이다.

![계산한 픽셀 위치에 그려진 두 컵](../../assets/posts/threejs-camera-projection/screen-pixel.png)

파란 컵은 계산한 대로 (900, 200)에 그려졌다. 빨간 컵은 앞으로 2m, 왼쪽으로 1.5m, 아래로 1m 떨어져 있고, 왼쪽과 아래쪽을 음수로 계산하면 (300, 600)이다. 두 컵의 크기는 같지만 깊이가 절반인 빨간 컵이 더 크게 보인다.

Three.js에서는 `project()`가 월드 좌표를 카메라 기준 좌표로 바꾼 다음 1번과 2번까지 계산한다.

```js
const ndc = cup.getWorldPosition(new THREE.Vector3()).project(camera);

const x = ((ndc.x + 1) / 2) * width; // 900
const y = ((1 - ndc.y) / 2) * height; // 200
```

## PerspectiveCamera와 OrthographicCamera

지금까지 다룬 `PerspectiveCamera`는 좌표를 깊이로 나눈다. `OrthographicCamera`는 이 나눗셈을 하지 않는다. 그래서 물체가 멀어져도 크기가 그대로다. 이 방식을 **직교 투영**이라고 한다.

![같은 식탁 세 개를 두 카메라로 그린 결과](../../assets/posts/threejs-camera-projection/orthographic.png)

두 화면은 같은 자리에서 같은 방향을 본 결과다. 왼쪽은 뒤에 있는 식탁일수록 작아지고 바닥의 격자가 멀리서 모인다. 오른쪽은 세 식탁의 크기가 같고 격자도 끝까지 평행하다.

이 차이는 카메라에 보이는 공간의 모양에서 나온다.

![두 카메라에 보이는 공간과 near에 맺힌 상](../../assets/posts/threejs-camera-projection/view-volume.png)

`PerspectiveCamera`에서는 물체의 각 점이 카메라를 향해 한 점으로 모이고, `OrthographicCamera`에서는 평행하게 옮겨진다. 빨간 컵과 파란 컵은 크기가 같지만, 왼쪽 화면에서는 더 멀리 있는 빨간 컵이 작게 보이고 오른쪽 화면에서는 같은 크기로 보인다. 회색 컵은 보이는 공간 밖에 있어서 어느 화면에도 나오지 않는다.

깊이로 나누지 않으므로 시야각도 없다. `fov`와 `aspect` 대신 보이는 범위의 상하좌우 끝을 길이로 정한다. `near`와 `far`의 역할은 같다.

```js
// left, right, top, bottom, near, far
const camera = new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 100);
```

앞의 파란 컵처럼 오른쪽으로 3m, 위로 2m 떨어진 물체를 이 카메라로 그리면, 오른쪽은 3 ÷ 6 = 0.5, 위쪽은 2 ÷ 4 = 0.5다. 1200 × 800 화면에서는 (900, 200)이고, 깊이가 4m에서 8m로 늘어도 위치가 바뀌지 않는다. `PerspectiveCamera`에서는 깊이가 8m가 되면 가운데에 더 가까운 (750, 300)으로 옮겨진다.

|                  | PerspectiveCamera         | OrthographicCamera       |
| ---------------- | ------------------------- | ------------------------ |
| 깊이로 나누기    | 함                        | 하지 않음                |
| 멀리 있는 물체   | 작아짐                    | 크기 그대로              |
| 보이는 공간      | 끝이 잘린 피라미드        | 직육면체                 |
| 범위를 정하는 값 | fov, aspect               | left, right, top, bottom |
| 확대하는 방법    | fov 줄이기, 가까이 가기   | zoom 키우기              |
| 쓰는 곳          | 실제처럼 보여야 하는 장면 | 도면, 평면도, 2D 화면    |

`OrthographicCamera`는 앞으로 다가가도 물체가 커지지 않으므로, 확대하려면 `zoom`을 키우고 `updateProjectionMatrix()`를 호출한다. React Three Fiber에서는 `<Canvas orthographic>`으로 사용할 수 있다.

## 360° 방 사진에 적용

앞선 글에서 다룬 360° 방 사진 프로젝트의 카메라 설정은 다음과 같다. 세로로 긴 화면에서는 좌우가 좁게 보이므로 더 넓은 fov로 시작한다.

```tsx
const INITIAL_FOV = window.innerWidth < window.innerHeight ? 85 : 70;

<Canvas camera={{ fov: INITIAL_FOV, near: 0.05, far: 100 }}>
```

휠로 확대할 때도 카메라를 앞으로 옮기지 않고 fov를 줄인다. 360° 사진은 한 지점에서 찍은 것이라, 카메라가 그 자리를 벗어나면 사진과 식탁의 위치가 어긋난다.

방 사진은 카메라를 중심으로 하는 반지름 50m의 구 안쪽에 붙어 있다. far가 100이면 모두 보이지만 40으로 줄이면 가운데가 먼저 사라진다.

![far를 40으로 줄여 가운데가 잘린 방 사진](../../assets/posts/threejs-camera-projection/far-clipping.png)

구의 표면까지 직선거리는 어느 방향이든 50m다. 깊이는 정면에서 50m로 가장 크고 화면 가장자리로 갈수록 작아진다. 그래서 깊이가 40m보다 큰 가운데만 잘리고 가장자리는 남는다. 경계가 구였다면 사진 전체가 사라졌을 것이다.

## 마무리

카메라 기준 좌표를 깊이로 나누고, 유리창의 크기로 다시 나누면 화면에서의 위치가 나온다. fov와 aspect는 유리창의 크기를, near와 far는 그릴 범위의 앞뒤를 정한다. 깊이로 나누지 않는 `OrthographicCamera`에서는 거리가 달라져도 물체의 크기가 같다.

## 참고 자료

- [three.js 문서, PerspectiveCamera](https://threejs.org/docs/pages/PerspectiveCamera.html): fov, aspect, near, far의 정의와 기본값
- [three.js 문서, OrthographicCamera](https://threejs.org/docs/pages/OrthographicCamera.html): 직교 투영과 zoom
- [three.js 매뉴얼, Cameras](https://threejs.org/manual/pages/cameras.html): 절두체와 z-fighting
- [LearnOpenGL, Coordinate Systems](https://learnopengl.com/Getting-started/Coordinate-Systems): 로컬 좌표에서 화면 좌표까지의 전체 과정
- [Poly Haven, Small Empty Room 1](https://polyhaven.com/a/small_empty_room_1): 360° 방 사진 (CC0)
- [Poly Haven, Wooden Table 02](https://polyhaven.com/a/wooden_table_02): 식탁 3D 모델 (CC0)
