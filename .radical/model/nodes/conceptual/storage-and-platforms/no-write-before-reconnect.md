---
id: "700eca1b-9fbe-481c-9152-3969f3853e52"
type: "scenario"
label: "No write before Reconnect"
given: "A model kept by the browser in the file `shop.radical` (and one in the folder `shop-model`) holding the system \"Shop\", and the page loaded again, so the permission is not granted yet"
then: "before the grant nothing is read from or written to the file or folder, also when the user refuses the request; after it the model with \"Shop\" is read again, and an added \"Billing\" is saved to disk"
when: "the model shown is edited and a save of an empty model is asked for, and the user then grants access with Reconnect"
---
