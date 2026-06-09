document.addEventListener("DOMContentLoaded", function () {
    // Find the select element by its id
    const selectElement = document.getElementById("pageSize");
  
    if (selectElement) {
      // Create the new <option> elements
      const option10 = document.createElement("option");
      option10.value = "10";
      option10.textContent = "10";
  
      const option50 = document.createElement("option");
      option50.value = "50";
      option50.textContent = "50";
  
      // Append the new options to the select element
      selectElement.appendChild(option10);
      selectElement.appendChild(option50);
    }
  });
  