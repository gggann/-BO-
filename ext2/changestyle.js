// content-script.js（这是 content script，自带 chrome.runtime）  
function 일괄생성(){
    if(document.querySelector("#great_link"))

        {
            return
        }
        attachBadgesAndButtons();

    // 抽成函数：给每张图打 badge，给每行加“批量打开”按钮
    function attachBadgesAndButtons() {
      document.querySelectorAll('img[onclick^="contentsView("]').forEach(img => {
        if (img.nextSibling && img.nextSibling.id === 'great_link') return;
        const m = img.getAttribute('onclick').match(/contentsView\((\d+)\)/);
        if (!m) return;
        const contNo = m[1];
        const container = img.parentNode;
        if (getComputedStyle(container).position === 'static') {
          container.style.position = 'relative';
          container.style.display  = 'inline-block';
        }
        const badgeLink = document.createElement('a');
        badgeLink.id = 'great_link';
        badgeLink.href = `https://www.11st.co.kr/products/admin/reviews/detail?contNo=${contNo}`;
        badgeLink.target = "_blank"
        badgeLink.textContent = contNo;
        container.appendChild(badgeLink);
      });
  
      document.querySelectorAll('#tmall_grid tr').forEach(tr => {
        if (tr.dataset.hasBatchBtn) return;
        tr.dataset.hasBatchBtn = '1';
  
        const contNos = Array.from(tr.querySelectorAll('a#great_link'))
                            .map(a => a.textContent.trim());
        let td = tr.querySelector('td:last-child');
        if (!td) {
          td = document.createElement('td');
          tr.appendChild(td);
        }
  
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'batch-open-btn';
        btn.textContent = '한줄열기';
        btn.addEventListener('click', e => {
          e.preventDefault();
          chrome.runtime.sendMessage(
            { type: 'AGGREGATE_REVIEWS', contNos },
            resp => {
              if (resp?.status === 'ok') {
                console.log('聚合请求已发送，后台正在处理…');
              }
            }
          );
        });
        td.appendChild(btn);
      });
    }

  }

  (function() {
    setInterval(() => {
        일괄생성();
    }, 1000); // 每秒检查一次，或者根据页面刷新节奏调整间隔
  })();
  
  // (function(){
  //   // 要注入到页面环境的代码
  //   const overrideCode = `
  //     (function(){
  //       // 等待真正的 confirmBox 出现
  //       const obs = new MutationObserver(() => {
  //         if (typeof window.confirmBox === 'function') {
  //           // 用一个空函数替换原有功能，只打印 123
  //           window.confirmBox = function(flag) {
  //             console.log(123);
  //             // 如果你不想调用原函数，就不用 _origCB
  //             // const _origCB = window.confirmBox; // 已被覆盖
  //             // return _origCB.call(this, flag);
  //           };
  //           console.log('[page] confirmBox 已覆写为 console.log(123)');
  //           obs.disconnect();
  //         }
  //       });
  //       obs.observe(document.documentElement, { childList: true, subtree: true });
  //     })();
  //   `;
  
  //   // 注入脚本
  //   const s = document.createElement('script');
  //   s.textContent = overrideCode;
  //   (document.head || document.documentElement).appendChild(s);
  //   s.remove();
  // })();