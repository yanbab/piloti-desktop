import QtQuick 2.0
import calamares.slideshow 1.0

Presentation {
    id: presentation
    Slide {
        Rectangle { anchors.fill: parent; color: "#202024" }
        Image {
            source: "logo.svg"
            anchors.centerIn: parent
            width: 128; height: 128
            fillMode: Image.PreserveAspectFit
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 40
            color: "white"
            font.pixelSize: 18
            text: "Installing Piloti Desktop..."
        }
    }
}
