// One slideshow page: full-bleed image with a caption bar at the bottom.
import QtQuick 2.0
import calamares.slideshow 1.0

Slide {
    property string image
    property string title
    property string body

    Rectangle { anchors.fill: parent; color: "#202024" }
    Image {
        source: parent.image
        anchors { top: parent.top; left: parent.left; right: parent.right; bottom: caption.top }
        fillMode: Image.PreserveAspectFit
        smooth: true
    }
    Rectangle {
        id: caption
        anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
        height: 96
        color: "#2c2c2e"
        Column {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 4
            Text { color: "#ffffff"; font.pixelSize: 20; font.bold: true; text: title }
            Text {
                width: parent.width; color: "#deddda"; font.pixelSize: 14
                wrapMode: Text.WordWrap; text: body
            }
        }
    }
}
