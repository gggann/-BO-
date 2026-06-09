// checkLocalStorage.js
chrome.runtime.sendMessage({
    from: 'content',
    subject: 'checkLocalStorage',
    data: localStorage.getItem('an')
  });
setTimeout(() => {
  console.log(localStorage.getItem('an'))
}, 3000);
