---
title: "Web Worker와 OffscreenCanvas로 이미지 업로드 최적화하기"
meta_title: ""
description: "평균 10초 걸리던 이미지 업로드를 1.4초로 줄이고, 이미지 처리를 메인 스레드에서 분리해 화면 멈춤까지 해결한 과정."
date: 2026-05-29T09:00:00Z
image: "/images/posts/web-worker-offscreencanvas.png"
categories: ["트러블슈팅"]
tags: ["Web Worker", "OffscreenCanvas", "성능 최적화"]
draft: false
---

서비스를 개발하면서 겪은 이미지 업로드 성능 문제를 Web Worker와 OffscreenCanvas로 해결한 과정을 정리했다.

처음에는 단순히 업로드가 느린 문제로 보였지만, 원인을 확인해 보니 파일 크기, 이미지 처리 비용, 메인 스레드 블로킹이 함께 얽혀 있었다. 이 글에서는 문제의 원인과 검토한 방법, 최종 구조를 선택한 이유를 순서대로 다룬다.

## 문제 상황

처음에는 사용자가 선택한 이미지 원본을 그대로 서버에 전송했다.

스마트폰으로 촬영한 이미지는 보통 **3~8MB**였고, 업로드에 평균 **10초**, 느릴 때는 **30초**까지 걸렸다.

원인은 세 가지였다.

- **큰 원본 파일:** 리사이징이나 압축을 하지 않아 전송할 데이터가 많았다.
- **모바일 환경:** 네트워크가 상대적으로 불안정한 데다 카메라로 찍은 원본 이미지는 용량도 컸다.
- **다중 업로드:** 여러 장을 올리면 이미지마다 발생한 지연이 그대로 누적됐다.

따라서 전송 속도뿐 아니라 **사용자가 기다리는 전체 시간**을 줄여야 했다.

## Canvas API를 이용한 리사이징

클라이언트에서 이미지 크기를 줄이는 방법으로 Canvas API를 먼저 떠올렸다.

이미지를 `drawImage()`로 캔버스에 그리고 `toBlob()`으로 압축하면 전송할 파일의 크기를 줄일 수 있다. 실제로 용량과 업로드 시간이 모두 줄었다.

하지만 Canvas API는 기본적으로 **메인 스레드**에서 동작한다. 이미지 디코딩, 리사이징, 인코딩은 CPU를 많이 사용하므로, 그동안 브라우저가 사용자 입력과 화면 갱신을 제때 처리하지 못했다.

여러 장을 순서대로 처리하면 다음과 같은 문제가 생겼다.

- 이미지를 처리할 때마다 화면이 잠깐씩 멈췄다.
- 버튼 클릭, 스크롤, 입력 반응이 느려졌다.
- 사용자는 서비스가 멈췄다고 느끼게 됐다.

Canvas API만으로는 **파일 크기**를 줄일 수 있어도 **UI 블로킹**까지 해결하기는 어려웠다.

![](https://velog.velcdn.com/images/ehgns0305/post/dadf5404-8062-4842-882f-0b6904648ac0/image.png)

(UI 블로킹 발생)

## Web Worker와 OffscreenCanvas 조합

최종적으로 **Web Worker와 OffscreenCanvas**를 함께 사용했다.

Web Worker는 메인 스레드와 별도로 동작하는 백그라운드 스레드다. 이미지 디코딩, 리사이징, 압축처럼 CPU를 많이 쓰는 작업을 Worker에서 처리하면 메인 스레드는 화면 렌더링과 사용자 입력에 집중할 수 있다.

OffscreenCanvas는 DOM과 분리된 캔버스다. Worker에서도 캔버스를 만들고 이미지를 그린 뒤 `convertToBlob()`으로 결과를 얻을 수 있다. `sharp`나 `browser-image-compression` 같은 라이브러리를 추가하지 않아도 필요한 기능을 모두 구현할 수 있었다.

`createImageBitmap()`을 사용하면 이미지 디코딩도 Worker에서 처리할 수 있다. 전체 흐름은 다음과 같다.

1. 메인 스레드에서 `File` 객체를 Worker로 전달
2. `createImageBitmap()`으로 이미지 디코딩
3. `OffscreenCanvas`에 리사이징한 이미지 출력
4. `convertToBlob()`으로 압축
5. 완성된 `Blob`을 메인 스레드로 전달

메인 스레드는 무거운 연산에 관여하지 않으므로 파일 크기를 줄이면서 화면 멈춤도 막을 수 있다.

![](https://velog.velcdn.com/images/ehgns0305/post/054bcda5-7f30-41dc-997f-9a91e90fe791/image.png)
(Canvas API와 WebWorker + OffscreenCanvas 비교)

## Web Worker와 OffscreenCanvas의 필요성

JavaScript는 기본적으로 **단일 스레드**에서 동작한다. 브라우저는 스크립트 실행, 레이아웃 계산, DOM 업데이트, 사용자 입력 처리 등을 모두 메인 스레드에서 수행한다.

CPU를 많이 쓰는 작업이 메인 스레드를 오래 점유하면 클릭이나 입력 반응이 늦어지고, 스크롤과 애니메이션이 끊긴다. 사용자는 서비스가 느리거나 멈췄다고 느끼게 된다.

이 문제는 Core Web Vitals의 INP(Interaction to Next Paint)와도 관련이 있다. INP는 사용자가 상호작용한 뒤 다음 화면이 그려지기까지 걸린 시간을 측정하는 지표로, 메인 스레드에 긴 작업(Long Task)이 많을수록 나빠진다.

![](https://velog.velcdn.com/images/ehgns0305/post/8f582298-54a3-407a-944b-4a3d2057913d/image.png)

(수정 전 4MB 이미지 7개 다중 요청 시 Long task)

이미지 처리를 Worker로 옮기면 메인 스레드의 긴 작업이 줄어 사용자 입력에 더 빠르게 반응할 수 있다.

기존 `<canvas>` 요소는 DOM에 속해 있어 주로 메인 스레드에서 다룬다. 반면 **OffscreenCanvas**는 DOM과 분리되어 있어 Worker에서도 사용할 수 있다.

이미지 최적화는 보통 다음 단계를 거친다.

1. 이미지 디코딩
2. 원하는 크기로 리사이징
3. 압축 포맷으로 인코딩

리사이징과 인코딩에는 캔버스가 필요한데, 일반 Canvas API를 사용하면 이 작업이 메인 스레드에 남는다. OffscreenCanvas를 사용하면 디코딩부터 압축까지 모두 Worker에서 처리할 수 있다.

`createImageBitmap()`은 `Blob`, `File` 등을 디코딩해 비트맵을 비동기로 생성하는 API다. Worker에서도 호출할 수 있고, 디코딩한 결과를 캔버스에 바로 그릴 수 있다.

`<img>` 태그를 만들고 로드 이벤트를 기다리는 방식보다 흐름도 단순하다. 이미지 최적화에서는 리사이징에만 집중하기 쉽지만 **디코딩 비용**도 무시할 수 없으므로, 이 작업까지 Worker로 옮긴 의미가 컸다.

## 구현 방식

구현은 Worker의 이미지 처리와 메인 스레드의 통신으로 나뉜다.

Worker는 `file`, `maxWidth`, `quality`, `format` 값을 받아 다음 순서로 작업한다.

1. `createImageBitmap(file)`로 이미지 디코딩
2. 너비가 `maxWidth`를 넘으면 비율을 유지하며 리사이징
3. `OffscreenCanvas`에 이미지 출력
4. `convertToBlob()`으로 압축
5. 결과 `Blob`을 메인 스레드로 전달

```tsx
/// <reference lib="webworker" />

self.onmessage = async (event: MessageEvent) => {
  const {
    file,
    maxWidth = 1920,
    quality = 0.8,
    format = "image/jpeg",
  } = event.data;

  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;

    if (width > maxWidth) {
      height = Math.round((height * maxWidth) / width);
      width = maxWidth;
    }

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      throw new Error("Canvas 2D context not available");
    }

    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({
      type: format,
      quality,
    });

    bitmap.close();

    self.postMessage({ success: true, blob, width, height });
  } catch (error) {
    self.postMessage({
      success: false,
      error: (error as Error).message,
    });
  }
};
```

무거운 작업은 모두 Worker에서 끝나고, 메인 스레드는 최적화된 결과만 받는다.

사용이 끝난 `ImageBitmap`은 `bitmap.close()`로 정리했다. 이미지를 여러 장 처리할 때 메모리 사용량을 줄이기 위해서다.

메인 스레드에서는 `processImage()` 함수가 Worker 생성, 메시지 전달, 결과 수신을 담당한다.

```tsx
const processImage = useCallback(
  async (file: File): Promise<File> => {
    if (!window.Worker) return file;

    return new Promise((resolve) => {
      const worker = new Worker(
        new URL("../workers/image-processor.worker.ts", import.meta.url),
        { type: "module" },
      );

      worker.onmessage = (event) => {
        const { success, blob } = event.data;
        worker.terminate();

        if (success && blob) {
          resolve(new File([blob], file.name, { type: blob.type }));
        } else {
          resolve(file);
        }
      };

      worker.onerror = () => {
        worker.terminate();
        resolve(file);
      };

      worker.postMessage({ file, maxWidth, quality });
    });
  },
  [maxWidth, quality],
);
```

Worker Pool을 사용하는 방법도 있지만, 이미지 한 장을 처리할 때마다 Worker를 만들고 종료하는 방식을 선택했다. 구현이 단순하고 생명주기를 추적하기 쉬우며 메모리 누수 가능성도 줄일 수 있다. 처리량이 아주 많지 않다면 유지보수에도 유리하다.

이미지 최적화에 실패해도 업로드는 가능해야 한다. 그래서 Worker에서 문제가 생기면 `reject`하지 않고 **원본 파일을 그대로 반환**하도록 했다. 브라우저가 Worker를 지원하지 않거나 예외가 발생해도 사용자는 이미지를 업로드할 수 있다.

최종 업로드 흐름은 다음과 같다.

1. 사용자의 파일 선택
2. 파일 수, 타입, 용량 검증
3. `processImage(file)`로 이미지 최적화
4. 최적화된 `File` 업로드
5. 업로드 상태를 UI에 반영

이미지 최적화 로직을 공통으로 사용하면서도 서비스 요구사항에 맞춰 업로드 시점을 조절할 수 있다.

## 개선 결과

적용 전후의 업로드 시간은 다음과 같다.

- **평균 업로드 시간:** 10초 → 1.4초
- **최대 업로드 시간:** 30초 → 2.8초

평균 약 **86%**, 최대 약 **91%** 단축됐다.

업로드 중에도 **화면이 멈추지 않게 된 점**은 더 크게 느껴졌다. 버튼이 바로 반응하고 진행 상태가 보이면 사용자가 느끼는 답답함도 줄어든다. 특히 모바일에서 사진 여러 장을 한 번에 선택했을 때 체감 차이가 컸다.

## 마무리

성능 문제를 해결할 때는 빠른 도구를 찾기 전에 원인부터 확인해야 한다는 점을 다시 배웠다. 먼저 확인할 내용은 다음과 같다.

- 시간이 오래 걸리는 지점
- 네트워크, CPU, 렌더링 중 병목의 원인
- 속도 외에 사용자 경험에 미치는 영향

이번에는 **큰 이미지 파일**, **리사이징 비용**, **메인 스레드 블로킹**이 함께 얽혀 있었다. 압축만으로는 부족했기 때문에 이미지 처리 과정을 메인 스레드에서 분리했다.

Web Worker와 OffscreenCanvas는 이미지 업로드뿐 아니라 3D 렌더링, 실시간 데이터 처리, 머신러닝 추론처럼 메인 스레드를 오래 점유하는 작업에도 활용할 수 있다.

규모가 큰 시스템이 아니어도 효과는 충분했다. 이미지 업로드 같은 일상적인 기능에서도 작업을 별도 스레드로 옮기는 것만으로 체감 성능이 크게 좋아졌다.

비슷한 문제를 겪고 있다면 이미지 파일의 크기와 함께 **처리 작업이 실행되는 스레드**도 확인해 보길 권한다.

## 참고 자료

- MDN — [Using Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers)
- web.dev — [Web worker overview](https://web.dev/learn/performance/web-worker-overview?hl=ko)
- MDN — [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas)
- web.dev — [OffscreenCanvas: speed up your canvas operations with a web worker](https://web.dev/articles/offscreen-canvas)
- web.dev — [Interaction to Next Paint (INP)](https://web.dev/articles/inp)
- Evil Martians — [Faster WebGL/Three.js with OffscreenCanvas](https://evilmartians.com/chronicles/faster-webgl-three-js-3d-graphics-with-offscreencanvas-and-web-workers)
- Chrome for Developers — [Transferable objects are lightning fast](https://developer.chrome.com/blog/transferable-objects-lightning-fast)
