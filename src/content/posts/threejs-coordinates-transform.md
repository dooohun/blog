---
title: "Three.js의 좌표계와 변환"
meta_title: ""
description: "식탁과 컵 예시로 로컬 좌표와 월드 좌표의 차이 / 크기, 회전, 이동의 적용 순서를 계산하고 React Three Fiber 코드 예시로 확인"
date: 2026-12-29T09:00:00Z
categories: ["학습"]
tags: ["three.js", "React Three Fiber", "선형대수"]
draft: false
---

Three.js에서 물체의 위치는 `position`으로 정한다. 그런데 물체를 그룹으로 묶고 그룹을 돌리거나 키우면, `position`에 적은 숫자와 화면에 보이는 위치가 달라진다. 이 글은 식탁과 컵을 예로 들어 그 차이를 계산하고, 360° 방 사진에 식탁을 배치하는 프로젝트에 적용한 내용이다.

Three.js의 좌표축은 +x가 오른쪽, +y가 위쪽, +z가 화면 앞쪽이다.

![Three.js의 x, y, z 좌표축과 방향](../../assets/posts/threejs-coordinates-transform/coordinate-axes.png)

(그림은 [Discover three.js](https://discoverthreejs.com/book/first-steps/transformations/)의 좌표계 그림을 참고했음)

## 로컬 좌표와 월드 좌표

식탁이 월드 원점에서 오른쪽으로 5만큼 떨어져 있고, 컵은 식탁 중앙에서 오른쪽으로 1만큼 떨어져 있다. 식탁의 높이는 생각하지 않는다.

```tsx
/**
 * 코드는 React Three Fiber로 작성했음
 * version) three.js 0.188.0
 */
<group position={[5, 0, 0]}>
  <Table />
  <Cup position={[1, 0, 0]} />
</group>
```

컵의 `position`은 1이지만 월드 원점에서 잰 거리는 5 + 1 = 6이다. 1처럼 부모의 중심에서 잰 값이 **로컬 좌표**, 6처럼 월드 원점에서 잰 값이 **월드 좌표**다. `position`에는 항상 로컬 좌표를 적는다. 부모가 없는 물체는 장면이 부모이므로 두 좌표가 같다.

식탁을 8로 옮기면 컵의 월드 좌표는 9가 된다. 이때 수정하는 값은 그룹의 `position`뿐이고 컵의 `position`은 그대로 1이다. 함께 움직이는 물체를 그룹으로 묶으면 부모의 값만 바꾸면 된다.

![그룹을 5에서 8로 옮겼을 때 컵의 월드 좌표 비교](../../assets/posts/threejs-coordinates-transform/position.png)

## 크기의 적용 범위

그룹에 `scale={2}`를 적용한다.

```tsx
<group position={[5, 0, 0]} scale={2}>
  <Table />
  <Cup position={[1, 0, 0]} />
</group>
```

식탁과 컵이 모두 2배로 커지고, 식탁 중앙과 컵 사이의 거리도 1에서 2로 늘어난다. 그룹의 위치인 5는 바뀌지 않으므로 컵의 월드 x좌표는 5 + 2 = 7이다.

5는 월드 원점에서 그룹까지, 1은 그룹의 중심에서 컵까지 잰 값이다. `scale`은 그룹 안에서 잰 값에만 곱해진다. 5까지 2배로 만들려면 바깥에 그룹을 하나 더 두고 `scale`을 적용해야 한다.

| `scale={2}`의 위치 | 식탁 중앙 | 식탁 중앙에서 컵까지 | 컵의 월드 x좌표 |
| ------------------ | --------- | -------------------- | --------------- |
| 식탁 그룹          | 5         | 2                    | 7               |
| 바깥 그룹          | 10        | 2                    | 12              |

![그룹의 scale을 2로 바꿨을 때 컵의 월드 좌표 비교](../../assets/posts/threejs-coordinates-transform/scale.png)

## 축을 중심으로 한 회전

`rotation-y`는 y축을 중심으로 물체를 돌린다. 회전의자처럼 높이는 그대로이고 방향만 바뀐다. 각도가 양수이면 위에서 내려다볼 때 반시계 방향으로 돈다.

y축으로 θ만큼 회전한 좌표는 다음과 같다.

$$
x' = x\cos\theta + z\sin\theta, \qquad y' = y, \qquad z' = -x\sin\theta + z\cos\theta
$$

식탁 그룹을 90° 돌리면 cos θ는 0, sin θ는 1이다. 식탁 중앙에서 오른쪽으로 1만큼 떨어진 컵 (1, 0, 0)은 (0, 0, −1)로 옮겨진다. 식탁 중앙에서 안쪽으로 1만큼 떨어진 위치다. 여기에 식탁의 위치를 더하면 컵의 월드 좌표는 (5, 0, −1)이다.

![위에서 내려다본 식탁의 회전 전후 비교](../../assets/posts/threejs-coordinates-transform/rotation.png)

## 크기, 회전, 이동의 순서

로컬 좌표를 월드 좌표로 바꿀 때는 **반드시 크기 → 회전 → 이동의 순서로 계산해야 한다.**

1. **크기**: 자식의 로컬 좌표에 그룹의 `scale`을 곱한다.
2. **회전**: 1의 결과를 그룹의 `rotation`만큼 돌린다.
3. **이동**: 2의 결과에 그룹의 `position`을 더한다.

Three.js도 이 순서로 계산한다. 코드에 `position`을 먼저 적어도 계산 순서는 바뀌지 않는다. 앞의 식탁 그룹에 세 변환을 모두 적용하면 다음과 같다.

```tsx
<group position={[5, 0, 0]} rotation-y={Math.PI / 2} scale={2}>
  <Table />
  <Cup position={[1, 0, 0]} />
</group>
```

| 단계     | 컵의 좌표  | 기준      |
| -------- | ---------- | --------- |
| 시작     | (1, 0, 0)  | 식탁 중앙 |
| 크기 2배 | (2, 0, 0)  | 식탁 중앙 |
| 회전 90° | (0, 0, −2) | 식탁 중앙 |
| 이동 +5  | (5, 0, −2) | 월드 원점 |

크기와 회전을 계산하는 동안에는 그룹의 `position`을 사용하지 않는다. 5는 마지막에 한 번만 더한다.

처음에는 5와 2를 먼저 더해 (7, 0, 0)을 만들고 90° 돌려 (0, 0, −7)이라고 계산하기 쉽다. 그룹의 위치를 더하는 계산이 곧 이동이므로, 이 방법은 이동을 회전보다 먼저 적용한 것이다. 회전은 원점을 중심으로 돌기 때문에 이동을 먼저 하면 식탁이 월드 원점 주위를 크게 돈다. 회전을 먼저 하면 식탁은 제자리에서 돈다.

![회전 후 이동과 이동 후 회전의 결과 비교](../../assets/posts/threejs-coordinates-transform/order.png)

크기를 2배로 키운 다음 두 변환의 순서를 바꾼 결과를 위에서 내려다본 그림이다. 왼쪽이 Three.js의 계산 순서다.

## 변환 행렬

앞의 세 단계는 행렬의 곱으로 나타낼 수 있다.

$$
p_{world} = T \cdot R \cdot S \cdot p_{local}
$$

행렬은 점에 가까운 오른쪽부터 적용되므로 크기 S, 회전 R, 이동 T의 순서가 된다. 세 행렬을 미리 곱해 두면 점이 아무리 많아도 행렬 하나만 곱하면 된다.

크기와 회전은 3×3 행렬로 나타낼 수 있지만 이동은 덧셈이라 나타낼 수 없다. 그래서 점의 좌표 끝에 1을 붙이고 4×4 행렬을 사용한다. 마지막 열에 적은 이동값이 1과 곱해져 그대로 더해진다. 앞의 예시를 계산하면 표와 같은 (5, 0, −2)가 나온다.

$$
\begin{pmatrix} 0 & 0 & 2 & 5 \\ 0 & 2 & 0 & 0 \\ -2 & 0 & 0 & 0 \\ 0 & 0 & 0 & 1 \end{pmatrix}
\begin{pmatrix} 1 \\ 0 \\ 0 \\ 1 \end{pmatrix}
=
\begin{pmatrix} 5 \\ 0 \\ -2 \\ 1 \end{pmatrix}
$$

그룹이 여러 겹이면 부모의 월드 행렬을 왼쪽에 곱한다.

$$
M_{world} = M_{parent} \cdot M_{local}
$$

Three.js는 두 행렬을 각각 `matrixWorld`와 `matrix`에 저장한다. 월드 좌표는 `getWorldPosition()`으로 확인할 수 있다.

행렬의 곱을 오른쪽부터 읽는 이유는 3Blue1Brown 한국어의 [선형변환의 합성과 행렬의 곱셈](https://www.youtube.com/watch?v=gXjCxYuEybQ&t=250s) 영상에 그림으로 잘 설명되어 있다. 영상은 원점이 고정된 선형변환을 다루므로, 원점을 옮기는 이동은 나오지 않는다.

## 360° 방 사진에 적용

[Small Empty Room 1](https://polyhaven.com/a/small_empty_room_1)이라는 360° 방 사진에 식탁을 배치하는 프로젝트를 Claude Code로 만들었다. 사진 속 방은 월드 축에서 −38.5° 돌아가 있다. 벽과 식탁의 월드 좌표를 하나씩 구하는 대신, 방 전체를 그룹으로 묶어 한 번만 돌렸다.

```tsx
export const ROOM_ROTATION_Y = (-38.5 * Math.PI) / 180

<group ref={roomRef} rotation-y={ROOM_ROTATION_Y}>
  {/* 바닥, 벽, 식탁 */}
</group>
```

![같은 시점에서 본 360° 방 사진과 3D 구조](../../assets/posts/threejs-coordinates-transform/room.png)

왼쪽은 사진 위에 식탁을 놓은 화면이고, 오른쪽은 사진을 숨기고 같은 자리에 있는 바닥과 벽을 표시한 화면이다.

그룹 안에서는 벽이 x축, z축과 나란하므로 식탁이 벽을 넘지 않게 막는 계산도 간단하다.

바닥을 클릭해 식탁을 놓을 때는 반대 방향의 변환이 필요하다. 클릭한 지점은 월드 좌표로 들어오지만 식탁의 `position`에는 방을 기준으로 한 로컬 좌표를 적어야 한다. `worldToLocal()`은 월드 행렬의 역행렬을 곱해 좌표를 바꾼다.

```tsx
const { x, z } = roomRef.current.worldToLocal(event.point.clone());
onPlace(x, z);
```

이 변환을 빼면 월드 좌표가 로컬 좌표로 저장되고, 방의 회전이 한 번 더 적용된다. (0.9, 0, 0)을 클릭하면 식탁은 (0.70, 0, 0.56)에 놓인다. 원점과의 거리는 같고 방향만 38.5° 어긋난다.

![worldToLocal 적용 여부에 따른 식탁 위치 비교](../../assets/posts/threejs-coordinates-transform/world-to-local.png)

위에서 내려다본 3D 구조다. 변환을 적용하면 클릭한 곳에 식탁의 중심이 놓이고, 빼면 식탁이 옆으로 벗어난다.

## 마무리

`position`은 부모의 중심에서 잰 로컬 좌표다. 여기에 부모의 크기, 회전, 이동을 차례로 적용하면 월드 좌표가 된다.

## 참고 자료

- [Discover three.js, Transformations and Coordinate Systems](https://discoverthreejs.com/book/first-steps/transformations/): 좌표축 그림
- [3Blue1Brown 한국어, 선형변환의 합성과 행렬의 곱셈](https://www.youtube.com/watch?v=gXjCxYuEybQ): 행렬 곱의 순서
- [Poly Haven, Small Empty Room 1](https://polyhaven.com/a/small_empty_room_1): 360° 방 사진 (CC0)
- [Poly Haven, Wooden Table 02](https://polyhaven.com/a/wooden_table_02): 식탁 3D 모델 (CC0)
