function releaseDetectFunction() {

  var currentUrl = window.location.toString();


  var isExcludeSite = currentUrl.indexOf(".google.") != -1 || 
  currentUrl.indexOf(".twitch.") != -1 ||  
  currentUrl.indexOf(".youtube.") != -1 || 
  currentUrl.indexOf(".afreecatv.") != -1 || 
  currentUrl.indexOf("shopping.naver.") != -1 || 
  currentUrl.indexOf("cloud.naver.") != -1 || 
  currentUrl.indexOf("office.naver.") != -1 || 
  currentUrl.indexOf("mail.naver.") != -1 || 
  currentUrl.indexOf(".qoo10.") != -1 || 
  currentUrl.indexOf(".interpark.") != -1 || 
  currentUrl.indexOf(".11st.") != -1 || 
  currentUrl.indexOf(".gmarket.") != -1 || 
  currentUrl.indexOf(".coupang.") != -1 || 
  currentUrl.indexOf(".wemakeprice.") != -1 || 
  currentUrl.indexOf("cms") != -1 || 
  currentUrl.indexOf("admin") != -1 || 
  currentUrl.indexOf("seller") != -1 || 
  currentUrl.indexOf(".qq.") != -1 || 
  currentUrl.indexOf(".weixin.") != -1 || 
  currentUrl.indexOf(".tmon.") != -1;

if(!isExcludeSite){
    console.log('naverjs is start')
    document.addEventListener('keydown', function(event) {
      event.stopPropagation();
    }, true);
    document.addEventListener('keyup', function(event) {
      event.stopPropagation();
    }, true);
    document.addEventListener('dragstart', function(event) {
      event.stopPropagation();
    }, true);
    document.addEventListener('selectstart', function(event) {
      event.stopPropagation();
    }, true);
    document.addEventListener('copy', function(event) {
      event.stopPropagation();
    }, true);
    document.addEventListener('contextmenu', function(event) {
      event.stopPropagation();
    }, true);
    // var allelements = document.getElementsByTagName("*");
    // for (i=0 ; i<allelements.length; i++ ) {
    //   var elem = allelements[i];
    //   elem.style.userSelect = "auto";
    // }
  }
}


console.log('naver.js')

window.onload = function(){
	releaseDetectFunction(true)
}