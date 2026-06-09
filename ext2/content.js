// content.js

// 1. 初始化分页大小输入功能
function initCustomPageSize() {
  if(document.querySelector('#customPageSize')){
    return
  }
  const select = document.getElementById('pageSize');
  if (!select) return; // 页面没这个控件就跳过

  // 1.1 如果已经插入过，就不要重复插入
  if (document.getElementById('customPageSize')) return;

  // 1.2 创建 input 并插入到 select 之后
  const input = document.createElement('input');
  input.type = 'number';
  input.id = 'customPageSize';
  input.placeholder = '개수지정';
  input.style.cssText = 'width:80px; margin-left:8px;';
  select.insertAdjacentElement('afterend', input);

  // 1.3 监听 input 变化
  input.addEventListener('change', () => {
    const val = input.value.trim();
    if (!val || isNaN(val) || parseInt(val, 10) <= 0) {
      return; // 非法值忽略
    }

    // 查找或新增对应的 option
    let opt = select.querySelector(`option[value="${val}"]`);
    if (opt) {
      opt.selected = true;
    } else {
      // 删除旧的自定义项
      const old = select.querySelector('option[data-custom="1"]');
      if (old) old.remove();

      // 新建并选中
      opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      opt.setAttribute('data-custom', '1');
      opt.selected = true;
      select.appendChild(opt);
    }


      // 如果页面用 jQuery 绑定了 change 事件，也可以手动触发：
      const ev = new Event('change', { bubbles: true });
      select.dispatchEvent(ev);
  });

  movePageSizeControl()
}

// // 2. 在 window.onload 时调用
// window.addEventListener('load', () => {
//   initCustomPageSize();
// });
(function() {
  setInterval(() => {
    initCustomPageSize();
    
  }, 1000); // 每秒检查一次，或者根据页面刷新节奏调整间隔
})();

// content.js

function movePageSizeControl() {
  // 找到要移动的 div
  const ctrlDiv = document.querySelector('div[align="right"]');
  if (!ctrlDiv) return;

  // 找到目标 form
  const targetForm = document.querySelector('#ext-gen6 > form');
  if (!targetForm || !targetForm.parentNode) return;

  // 插入到 form 之前
  targetForm.parentNode.insertBefore(ctrlDiv, targetForm);
}

function 컴펌Y(flag) {
  // 1. 收集所有 checked 的 checkbox，取它们的 value
  const values = Array.from(
    document.querySelectorAll('input[type="checkbox"]:checked')
  ).map(cb => cb.value);

  if (values.length === 0) {
    console.warn('没有选中的项');
    return;
  }

  // 2. 拼成 confirmY 参数
  const confirmY = values.join(',');

  // 3. 构造请求参数
  const url = 'http://bo.11st.co.kr/browsing/ReviewAction.tmall';
  const params = new URLSearchParams();
  params.append('method', 'updateReviewConfirm');
  params.append('flag', flag);
  params.append('confirmY', confirmY);

  // 4. 发起 POST 请求
  axios.post(url, params, {
    withCredentials: true, // 保持同源 cookie
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  })
  .then(resp => {
    console.log('컴펌Y 成功，返回：', resp.data);
  })
  .catch(err => {
    console.error('컴펌Y 失败：', err);
  });
}

function 통과버튼(){
  if (document.querySelector('#일괄통과')) {
    return;
  }
  const ul = document.querySelector('#btnA');
  if (!ul) return;

  // ■ 일괄통과
  const liPass = document.createElement('li');
  const btnPass = document.createElement('button');
  btnPass.type = 'button';
  btnPass.textContent = '일괄통과';
  btnPass.id = '일괄통과';
  btnPass.addEventListener('click', () => {
    console.log(12);
    컴펌Y('Y');
  });
  liPass.appendChild(btnPass);
  ul.appendChild(liPass);

  // ■ 일괄불합격
  const liFail = document.createElement('li');
  const btnFail = document.createElement('button');
  btnFail.type = 'button';
  btnFail.textContent = '일괄불합격';
  btnFail.id = '일괄불합격';
  btnFail.addEventListener('click', () => {
    컴펌Y('N');
    console.log(23);
  });
  liFail.appendChild(btnFail);
  ul.appendChild(liFail);

  // ■ 일괄反选
  const liInvert = document.createElement('li');
  const btnInvert = document.createElement('button');
  btnInvert.type = 'button';
  btnInvert.textContent = '반전선택';
  btnInvert.id = '반전선택~';
  btnInvert.addEventListener('click', () => {
    document.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.checked = !cb.checked;
    });
    console.log('已反选所有复选框');
  });
  liInvert.appendChild(btnInvert);
  ul.appendChild(liInvert);

}

function 리뷰번호로상품번호찾기() {
  console.log(123)
  // 이미 생성된 요소가 있는 경우 중복 실행 방지
  if (document.querySelector('#리뷰번호')) {
    return;
  }

  // ul 요소 선택
  const ul = document.querySelector("#ext-gen6 > div.shadow > form > table > tbody > tr:nth-child(5) > td:nth-child(4)");
  if (!ul) console.log(55);

  // input과 button 요소 생성
  const input = document.createElement('input');
  input.type = 'text';
  input.id = "리뷰번호"
  input.placeholder = '리뷰 번호를 입력하세요';
  const button = document.createElement('button');
  button.id = '리뷰번호검색버튼';
  button.textContent = '검색';

  const span = document.createElement('span');
  span.id = '링크번호';
  span.style.marginLeft = '10px'; // 왼쪽 여백 추가
  span.style.fontWeight = 'bold'; // 글꼴 두께 설정
  span.style.color = 'red'; // 텍스트 색상 설정
  span.textContent = '-'


  // 버튼 클릭 이벤트 추가
  button.addEventListener('click', async e => {
    e.preventDefault();
    console.log('리뷰번호검색해서상품번호찾기'); // 클릭 시 console.log(123) 출력
    document.querySelector('#링크번호').textContent = ""
    document.querySelector("#prdNo").value = ""
    document.querySelector("#ordNo").value = ""

    const reviewNo = input.value.trim();
    if (!reviewNo) {
      console.log("리뷰 번호를 입력하세요.");
      return;
    }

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
      const ordNo = data.dataList[0]?.ordNo;
      const contNo = data.dataList[0]?.contNo
      if (prdNo) {
        console.log("상품 번호:", prdNo);
        document.querySelector("#prdNo").value = prdNo
        document.querySelector("#ordNo").value = ordNo
        document.querySelector('#링크번호').textContent = contNo


        document.querySelector("#btnC > li > a").click()

   
        setTimeout(() => {
          console.log(5,contNo)
          let linkss = document.querySelectorAll('a#great_link');
          linkss.forEach(a => {
           if(a.textContent == contNo) {
            a.style.backgroundColor = 'yellow';
           }
        });
        },1000);


      } else {
        console.log("상품 번호를 찾을 수 없습니다.");
        alert("상품 번호를 찾을 수 없습니다.");
      }
    } catch (error) {
      console.error("에러 발생:", error);
      alert("검색 중 에러가 발생했습니다.");
    }
  });


  const labelSpan = document.createElement('span');
  labelSpan.textContent = "리뷰번호: ";

  // ul에 input과 button 추가
  ul.appendChild(labelSpan);
  ul.appendChild(input);
  ul.appendChild(button);
  ul.appendChild(span);
}


// 等 DOM 完全就绪后执行
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', movePageSizeControl);
} else {
  movePageSizeControl();
  통과버튼()
  setTimeout(() => {
    리뷰번호로상품번호찾기() 
  }, 1000);

  setTimeout(() => {
  const pageSizeInput = document.querySelector("#pageSize");
  let a; // Declare your variable 'a'
  
  if (pageSizeInput) {
    pageSizeInput.addEventListener("input", function() {
      document.querySelector("#customPageSize").value = pageSizeInput.value;
    });
  } 
  }, 2000);
}

function checkImageCount() {
  const imageCount = document.querySelectorAll('#tmall_grid img').length;
  const resultLabel = document.querySelector("#ext-gen6 > div:nth-child(7) > label:nth-child(5)");

  if (resultLabel) {
    resultLabel.textContent = `검색결과 : ${imageCount} 건`;
  } else {
    console.warn("Label element not found: #ext-gen6 > div:nth-child(7) > label:nth-child(5)");
  }
}

// Call the function every 2 seconds (2000 milliseconds)
setInterval(checkImageCount, 2000);

// const targetNode = document.querySelector('#tmall_grid');
// const resultLabel = document.querySelector("#ext-gen6 > div:nth-child(7) > label:nth-child(5)");

// if (targetNode && resultLabel) {
//   const observer = new MutationObserver(function(mutationsList) {
//     for (let mutation of mutationsList) {
//       // 检查是否有子节点被添加或移除
//       if (mutation.type === 'childList') {
//         const imageCount = targetNode.querySelectorAll('img').length;
//         resultLabel.textContent = `검색결과 : ${imageCount} 건`;
//       }
//     }
//   });

//   // 配置 observer 需要监听的变化类型
//   const config = { childList: true, subtree: true };

//   // 开始监听目标节点
//   observer.observe(targetNode, config);

//   // 可选：在不需要监听时断开 observer
//   // observer.disconnect();
// } else {
//   console.warn("目标节点 (#tmall_grid) 或标签未找到。");
// }