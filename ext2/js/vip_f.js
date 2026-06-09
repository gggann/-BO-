function Command(v) {
    let oInput = document.createElement('textarea');
    oInput.innerHTML = v;
    document.body.appendChild(oInput);
    oInput.select();
    document.execCommand("Copy");
    oInput.style.display = 'none'
    document.body.removeChild(oInput);
}


const inputBox = document.createElement('input');
inputBox.type = 'text';
inputBox.id = 'inputBox';
inputBox.style.position = 'fixed';
// inputBox.style.right = '20px';
// inputBox.style.bottom = '10px';
// inputBox.style.zIndex = '9999';
inputBox.style.right = '2vw';
inputBox.style.bottom = '1vh';
inputBox.style.width = '6vw';
inputBox.style.height = '2vh';
inputBox.style.zIndex = '9999';


const inputBox_삭제 = document.createElement('input');
inputBox_삭제.type = 'text';
inputBox_삭제.id = 'inputBox_삭제';
inputBox_삭제.style.position = 'fixed';
// inputBox_삭제.style.right = '20px';
// inputBox_삭제.style.bottom = '40px';
inputBox_삭제.style.zIndex = '9999';
inputBox_삭제.style.right = '2vw';
inputBox_삭제.style.bottom = '3vh';
inputBox_삭제.style.width = '6vw';
inputBox_삭제.style.height = '2vh';

const inputBox_영구삭제 = document.createElement('input');
inputBox_영구삭제.type = 'text';
inputBox_영구삭제.id = 'inputBox_영구삭제';
inputBox_영구삭제.style.position = 'fixed';
// inputBox_영구삭제.style.right = '20px';
// inputBox_영구삭제.style.bottom = '70px';
inputBox_영구삭제.style.right = '2vw';
inputBox_영구삭제.style.bottom = '5vh';
inputBox_영구삭제.style.width = '6vw';
inputBox_영구삭제.style.height = '2vh';

inputBox_영구삭제.style.zIndex = '9999';
var 동시포함a = ''
var 동시포함b = ''




if (localStorage.getItem('inputValue')) {
    inputBox.value = localStorage.getItem('inputValue');
}

inputBox.addEventListener('keyup', function (e) {
    if (e.keyCode === 13) {
        localStorage.setItem('inputValue', e.target.value);
    }
    filter_keyword(e.target.value)
});



inputBox_삭제.addEventListener('keyup', function (e) {
    if (e.keyCode === 13) {
        삭제_keyword(e.target.value)
    }
});
inputBox_영구삭제.addEventListener('keyup', function (e) {
    if (e.keyCode === 13 && window.location.href.includes('interpark')) {
        console.log('영구삭제')
        let keywords = (e.target.value).split(',').map(keyword => keyword.toLowerCase());
        영구삭제_keyword(keywords)
    }
});
function 영구삭제_keyword(keywords) {

    const links = document.querySelectorAll('.goods');
    for (let i of links) {
        let name = i.querySelector('a.name').text.trim()
        for (let keyword of keywords) {
            if (name.includes(keyword)) {
                i.remove()
            }
        }
    }
}

function 삭제_keyword(value) {
    const keywords = value.split(',').map(keyword => keyword.toLowerCase());
    if (window.location.href.includes('tmon')) {
        삭제_keyword_tmon(keywords);
    } else if (window.location.href.includes('interpark')) {
        삭제_keyword_interpark(keywords);
    }
}
function 삭제_keyword_tmon(keywords) {
    const links = document.querySelectorAll('.item a');

    for (let link of links) {
        let display = 'block';
        for (let keyword of keywords) {
            keyword = keyword.trim().toLowerCase();
            if (link.title.toLowerCase().includes(keyword) && keywords !== '') {
                display = 'none';
                break;
            }
        }
        link.style.display = display;
    }
}
function 삭제_keyword_interpark(keywords) {
    const links = document.querySelectorAll('.goods');
    for (let link of links) {
        let display = 'block';
        for (let keyword of keywords) {
            keyword = keyword.trim().toLowerCase();
            if (link.querySelector('img').getAttribute('alt').trim().toLowerCase().includes(keyword) && keywords !== "") {
                display = 'none';
                break;
            }
        }
        link.style.display = display;
    }
}


function filter_keyword(value) {
    const keywords = value.split(',').map(keyword => keyword.toLowerCase());
    if (value.includes('/')) {
        동시포함a = value.split('/')[0]
        동시포함b = value.split('/')[1]
        if (window.location.href.includes('tmon')){동시포함_티몬();}
        if (window.location.href.includes('interpark')){동시포함_인터파크();}
        console.log(동시포함a,동시포함b,'동시포함a,b')
    }


    else if (window.location.href.includes('tmon')) {
        filter_keyword_tmon(keywords);
    } else if (window.location.href.includes('interpark')) {
        filter_keyword_interpark(keywords);
    }
}
function filter_keyword_tmon(keywords) {
    const links = document.querySelectorAll('.item a');
    for (let link of links) {
        let display = 'none';
        for (let keyword of keywords) {
            keyword = keyword.trim().toLowerCase();
            if (link.title.toLowerCase().includes(keyword)) {
                display = '';
                break;
            }
        }
        link.style.display = display;
    }
}
function filter_keyword_interpark(keywords) {
    const links = document.querySelectorAll('.goods');
    for (let link of links) {
        let display = 'none';
        for (let keyword of keywords) {
            keyword = keyword.trim().toLowerCase();
            if (link.querySelector('img').getAttribute('alt').trim().toLowerCase().includes(keyword)) {
                display = '';
                break;
            }
        }
        link.style.display = display;
    }
}
function 동시포함_티몬() {
    const links = document.querySelectorAll('.item a');
    for (let link of links) {
        let display = 'none';
        if (link.title.toLowerCase().includes(동시포함a) && link.title.toLowerCase().includes(동시포함b)) {
            display = '';
        }
        link.style.display = display;
    }
}
function 동시포함_인터파크() {
    const links = document.querySelectorAll('.goods');
    for (let link of links) {
        let display = 'none';
        if (link.querySelector('img').getAttribute('alt').trim().toLowerCase().includes(동시포함a) && link.querySelector('img').getAttribute('alt').trim().toLowerCase().includes(동시포함b)) {
            display = '';
        }
        link.style.display = display;
    }
}

function 보이는것가져오기(){
    딜아이디list = []
    딜명list = []
    딜가격list = []
    해외list = []
    구매수list = []
     rlist = []
     const regex = /\d+/g;
  
  
        $('.productImgList li.goods:visible').each(function () {
         // console.log($(this))
          let 딜 = JSON.parse($(this).find('a.name').attr('data-egs-info'))
          let 딜명 = $(this).find('a.name')[0].text.trim()
          let key = Object.keys(딜)[0]
          let 딜가격 = 딜[key].item_price;
          let 딜아이디 = 딜[key].item_no
        
          let 구매 = $(this)?.find('.buyCount')[0]?.textContent.trim()
          try {
              구매수 = 구매.match(regex)[0];
          } catch (error) {
              구매수 = 0;
          }
          let url = $(this).find('a.name')[0].href
          구매수list.push(구매수)
          딜아이디list.push(딜아이디)
          딜명list.push(딜명)
          딜가격list.push(딜가격)
          해외list.push(url)
          
         
        });
  
    let 리스트 = []
    for (let i = 0; i < 딜아이디list.length; i++) {
     // 리스트.push(parseInt(딜아이디list[i]) + '\t' + 딜명list[i] + '\t' + 딜가격list[i] + '\t' + 구매수list[i])
     리스트.push(parseInt(딜아이디list[i]) + '\t' + 딜명list[i] + '\t' + 딜가격list[i])
    }
    console.log(리스트.join('\n'))
    Command(리스트.join('\n'))
    document.querySelector("#anButton").textContent= "an" + 리스트.length
}
const button = document.createElement('button');

// 为按钮设置内容
button.innerHTML = 'ann'; 
button.id = 'anButton'; 
button.style.position = 'fixed'; 
// button.style.right = '20px'; 
// button.style.bottom = '70px'; 
button.style.right = '0.5vw'; 
button.style.bottom = '5vh';
button.style.zIndex = '9999';
button.addEventListener('click', function() {
    보이는것가져오기()
});
    document.body.appendChild(inputBox_영구삭제)
    document.body.appendChild(inputBox_삭제)
    document.body.appendChild(inputBox);
    document.body.appendChild(button);


