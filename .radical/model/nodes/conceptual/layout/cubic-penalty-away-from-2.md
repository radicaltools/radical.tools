---
id: "6b80e01d-b343-46bd-a377-a66ae31693fc"
type: "scenario"
label: "Cubic penalty away from √2"
given: "layouts whose bounding boxes are √2 : 1, squarer, and 0.5, 1 and 2 further from √2, wide and tall, and 6 elements laid out as one column and as a block"
then: "the aspect penalty is 0 at √2 : 1 and for a squarer box, 1 when the ratio is 1 further and 8 when it is 2 further (the cube of the deviation), the same for a tall box as for a wide one, and the column of 6 (4 : 1) has a higher composite score than the block"
when: "Smart Layout scores them"
---
