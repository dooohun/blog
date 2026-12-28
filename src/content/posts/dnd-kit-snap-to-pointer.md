---
title: "dnd-kit에 SnapToPointer modifier를 기여하기까지"
meta_title: ""
description: "drag-and-drop을 구현하며 겪은 어려움을 계기로 dnd-kit의 내부 구조를 살펴보고, SnapToPointer modifier를 기여한 과정과 배운 점을 정리한 기록."
date: 2026-05-28T09:00:00Z
image: "/images/posts/dnd-kit-snap-to-pointer.jpg"
categories: ["오픈소스"]
tags: ["dnd-kit", "오픈소스", "drag and drop"]
draft: false
---

오픈소스 기여는 개발자라면 한 번쯤 해보고 싶은 일이지만, 어디서부터 시작해야 할지 막막하다. 나도 그랬다. 이 글에서는 dnd-kit에 SnapToPointer modifier를 기여한 과정과 그때 배운 점을 정리했다.

### Drag and Drop 기능 구현

대학 IT 동아리 BCSD Lab에서 내부 관리 서비스를 개발하면서 회의 가능 시간을 선택하는 기능을 맡았다. Google Calendar에서 드래그로 일정을 만들듯, 마우스를 누른 채 셀 위를 지나가면 해당 시간대가 채워지는 기능이다. When2Meet의 주요 기능과 같다.

```tsx
const [dragStart, setDragStart] = useState<TimeSlotSelection | null>(null);
const [dragEnd, setDragEnd] = useState<TimeSlotSelection | null>(null);
const [dragging, setDragging] = useState(false);

const handleMouseDown = ({ timeFrom, timeTo, day }: TimeSlotSelection) => {
  setDragging(true);
  setDragStart({ timeFrom, timeTo, day });
};

const handleMouseUp = () => {
  const [startHourFrom, startMinuteFrom] = dragStart.timeFrom.split(':').map(Number);
  const [endHourTo, endMinuteTo] = dragEnd.timeTo.split(':').map(Number);

  // 위에서 아래로 드래그 vs 아래에서 위로 드래그를 직접 판별
  if (startHourFrom < endHourTo || ((startHourFrom === endHourTo) && (startMinuteFrom <= endMinuteTo))) {
    setSelectionRange((prev) => [...prev, { start: { time: dragStart.timeFrom, day: dragStart.day }, end: { time: dragEnd.timeTo, day: dragEnd.day } }]);
  } else if (...) { ... }
};
```

코드를 작성하면서 더 나은 설계 방법이 궁금해졌다.

드래그 방향(위→아래, 아래→위)을 시간 비교로 판별하고 셀마다 이벤트 핸들러를 붙이다 보니 생각보다 코드가 복잡했다. 기능은 동작했지만 처리하지 못한 엣지 케이스와 버그도 남아 있었다. 드래그를 처리하는 라이브러리들을 찾아보다가 dnd-kit을 알게 됐다.

### dnd-kit의 내부 구조

dnd-kit은 패키지별로 역할이 나뉘어 있다.

- `@dnd-kit/abstract`: Modifier, Sensor, DragDropManager 등 주요 개념의 인터페이스 정의
- `@dnd-kit/dom`: PointerSensor, SnapToPointer 등 DOM 환경에 맞는 구현
- `@dnd-kit/react`: React 바인딩

DragDropManager는 Draggable/Droppable 등록, 드래그 상태(DragOperation) 관리, 이벤트 발행, 충돌 감지를 모두 담당한다.

Sensor는 사용자 입력을 감지한다. PointerSensor는 `pointerdown` 이벤트가 발생하면 `manager.actions.setDragSource(id)`를 호출해 드래그를 시작하고, 포인터가 움직일 때마다 `manager.actions.move(coordinates)`로 위치를 업데이트한다.

그중 transform을 계산하는 방식이 눈에 띄었다. DragOperation에는 다음과 같은 getter가 있다.

```tsx
get transform() {
  const { x, y } = this.position.delta;
  let transform = { x, y };
  for (const modifier of this.modifiers) {
    transform = modifier.apply({ ...this.snapshot(), transform });
  }
  return transform;
}
```

포인터 이동량(`position.delta`)으로 transform을 만들고, 등록된 Modifier가 순서대로 값을 변환한다.

각 Modifier의 `apply()` 메서드는 DragOperationSnapshot을 받는다. 여기에는 드래그 중인 요소의 초기/현재 bounding rectangle(shape), 드래그를 시작한 이벤트(activatorEvent), 현재 transform이 담겨 있어 이를 조합해 다양한 동작을 구현할 수 있다.

내 코드가 복잡했던 이유도 알 수 있었다. 나는 드래그 방향, 시작 지점, 이벤트 타이밍을 모두 따로 관리했지만, dnd-kit은 이를 DragOperation 하나로 추상화했다.

### SnapToPointer 구현

오픈소스에 기여하고 싶다는 생각이 들었을 때, 내부 구조를 어느 정도 알고 있던 dnd-kit이 떠올랐다. 이슈를 살펴보다가 [#1863](https://github.com/clauderic/dnd-kit/issues/1863)을 발견했다.

드래그할 때 아이템의 중앙을 커서에 맞춰 달라는 요청이었다. dnd-kit은 기본적으로 처음 클릭한 위치의 offset을 유지한다. 하지만 드래그 오버레이를 쓰거나 카드처럼 큰 요소를 옮길 때는 클릭한 위치와 관계없이 요소의 중앙을 커서에 맞추는 편이 자연스럽다.

처음에는 SnapCenterToCursor라는 이름으로, 요소의 중앙이 커서에 오도록 transform을 보정하는 modifier를 만들었다. 동작은 세 단계로 나뉜다.

- 드래그를 시작한 커서 위치를 `activatorEvent.clientX / clientY`로 읽는다
- 요소의 boundingRectangle로 기준 좌표(anchorX, anchorY)를 계산한다
- 현재 transform에 커서 위치와 기준 좌표의 차이를 더해 반환한다

코드로 나타내면 다음과 같다.

```tsx
const x = transform.x + activatorEvent.clientX - anchorX;
const y = transform.y + activatorEvent.clientY - anchorY;
```

회의 시간 선택 기능을 만들 때 어려움을 겪었던 좌표 계산과 비슷했다. 당시에는 엣지 케이스를 모두 처리하지 못했지만, 이번에는 정리된 형태로 다룰 수 있었다.

### 메인테이너의 리뷰

PR을 올리자 리뷰어가 중앙만 지원하면 제한적이니 다른 기준점도 지원하면 좋겠다는 의견을 남겼다.

![메인테이너의 첫 번째 리뷰](https://velog.velcdn.com/images/ehgns0305/post/eb256b1c-0994-450c-85fd-53c9cf379914/image.png)

카드의 우측 상단에 커서를 맞추고 싶은 경우도 있으므로 타당한 의견이었다.

그래서 anchor 옵션을 추가했다.

```tsx
type Anchor =
  | "center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export class SnapToPointer extends Modifier<DragDropManager, Options> {
  apply({ activatorEvent, shape, transform }: DragOperation) {
    if (!shape || !(activatorEvent instanceof PointerEvent)) {
      return transform;
    }
    const anchor = this.options?.anchor ?? "center";
    const { boundingRectangle, center } = shape.initial;

    let anchorX: number;
    let anchorY: number;

    // anchor 처리
    switch (anchor) {
      case "top-left":
        anchorX = boundingRectangle.left;
        anchorY = boundingRectangle.top;
        break;
      case "top-right":
        anchorX = boundingRectangle.right;
        anchorY = boundingRectangle.top;
        break;
      case "bottom-left":
        anchorX = boundingRectangle.left;
        anchorY = boundingRectangle.bottom;
        break;
      case "bottom-right":
        anchorX = boundingRectangle.right;
        anchorY = boundingRectangle.bottom;
        break;
      default:
        anchorX = center.x;
        anchorY = center.y;
    }

    // 이하 생략
  }
}
```

정해진 값 중에서 고르는 방식이라 직관적이고 자동완성도 지원되어 괜찮은 구현이라고 생각했다.

이후 두 번째 리뷰를 받았다.

![메인테이너의 두 번째 리뷰](https://velog.velcdn.com/images/ehgns0305/post/d02957c4-5223-4ad5-a3ef-5f32291ff787/image.png)

anchor를 비율(percentage)로 표현하는 편이 더 좋다는 의견이었다. 이 방식을 사용하면 미리 정한 위치뿐 아니라 원하는 위치에 요소를 맞출 수 있다. 의견에 동의해 구현을 바꿨다.

```ts
export class SnapToPointer extends Modifier<DragDropManager, Options> {
  apply({ activatorEvent, shape, transform }: DragOperation) {
    if (!shape || !(activatorEvent instanceof PointerEvent)) {
      return transform;
    }

    const anchor = this.options?.anchor ?? DEFAULT_ANCHOR;
    const { boundingRectangle } = shape.initial;

    const anchorX = boundingRectangle.left + boundingRectangle.width * anchor.x;
    const anchorY = boundingRectangle.top + boundingRectangle.height * anchor.y;

    return {
      x: transform.x + activatorEvent.clientX - anchorX,
      y: transform.y + activatorEvent.clientY - anchorY,
    };
  }

  static configure = configurator(SnapToPointer);
}
```

드래그한 요소(boundingRectangle)의 너비와 높이에 anchor 값을 곱해 기준 위치를 정했다. 코드가 줄었고 더 다양한 상황에서 사용할 수 있게 됐다.

구현 코드는 30줄 남짓이었지만, 머지되기까지 추가로 처리할 일이 많았다.

- 명시적 반환 타입을 추가해 DTS 빌드 에러 수정
- import 경로 수정
- 라이브러리의 버전 관리 방식에 맞춰 changeset 파일 추가
- modifiers 레퍼런스 문서에 SnapToPointer 내용 추가

오픈소스에 기여하려면 코드 작성뿐 아니라 라이브러리의 규칙과 빌드 시스템을 이해하고 문서도 함께 관리해야 한다는 것을 배웠다.

### 마무리

PR [\[experimental\] Add SnapToPointer modifier #2028](https://github.com/clauderic/dnd-kit/pull/2028)이 머지됐다. 구현은 하루 만에 끝났지만, 더 나은 API를 두고 리뷰어와 논의하는 데 더 많은 시간이 걸렸다. 혼자였다면 첫 번째 설계로 끝냈겠지만, 리뷰 덕분에 더 유연한 설계로 완성할 수 있었다.

BCSD Lab에서 드래그 기능을 구현하며 겪은 어려움도 도움이 됐다. 그 경험이 없었다면 dnd-kit의 구조를 이렇게 빠르게 이해하지 못했을 것이다. 잘 만든 추상화가 왜 필요한지도 더 분명하게 알 수 있었다.
