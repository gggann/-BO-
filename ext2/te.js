try {
    // 서버에 요청 보내기
    const response = await fetch(
      "http://bo.11st.co.kr/review/ReviewPaymentsAction.tmall?method=getReviewPaymentsList",
      {
        method: "POST",
        headers: {
          "accept": "*/*",
          "accept-language":
            "zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6,ko;q=0.5,ja;q=0.4",
          "content-type": "application/x-www-form-urlencoded",
          "proxy-connection": "keep-alive",
          "x-requested-with": "XMLHttpRequest",
        },
        referrer:
          "http://bo.11st.co.kr/browsing/ReviewAction.tmall?method=getReviewOcbRewardList&menuNo=40406",
        referrerPolicy: "strict-origin-when-cross-origin",
        body: `start=0&limit=20&ordNo=&contMapNo=${reviewNo}&prdNo=&memNo=&memID=&aprvStatCd=&movieEvalScore=9999&dispCtgr1No=0&dispCtgr2No=0&dispCtgr3No=0&bgnDate=&endDate=&dlvryBgnDate=&dlvryEndDate=`,
        credentials: "include",
      }
    );

    // 응답 파싱
    const data = await response.json();
    console.log("응답 데이터:", data);

    // 상품 번호 추출
    const prdNo = data.dataList[0]?.prdNo;
    if (prdNo) {
      console.log("상품 번호:", prdNo);
      alert(`상품 번호: ${prdNo}`);
    } else {
      console.log("상품 번호를 찾을 수 없습니다.");
      alert("상품 번호를 찾을 수 없습니다.");
    }
  } catch (error) {
    console.error("에러 발생:", error);
    alert("검색 중 에러가 발생했습니다.");
  }
