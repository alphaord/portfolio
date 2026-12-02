export default class DialogBox extends Phaser.Scene {
    constructor() {
        super({ key: 'dialogBox' });
    }

    create(data) {
        const dialogBackground = this.add.graphics();
        dialogBackground.fillStyle(0x000000, 0.7);
        dialogBackground.fillRect(300, 200, 600, 300);

        const titleText = this.add.text(350, 240, "Vous avez trouvé " + data.proprietes.item_name, { fontSize: '24px', fill: '#fff' });
        const messageText = this.add.text(350, 280, data.proprietes.item_description, { fontSize: '24px', fill: '#fff' });

        const okButton = this.add.text(630, 400, 'OK', { fontSize: '24px', fill: '#fff' });
        messageText.setDepth(1);
        okButton.setDepth(1);
        okButton.setInteractive();

        okButton.on('pointerover', () => { okButton.setScale(1.1); });
        okButton.on('pointerout', () => { okButton.setScale(1); });

        const fermer = () => {
            this.scene.stop('dialogBox');
            this.scene.resume(data.sceneToResume);
            if (this.scene.get(data.sceneToResume).cameras.main._fadeAlpha > 0) {
                this.scene.get(data.sceneToResume).cameras.main.resetFX();
            }
        };

        okButton.on('pointerdown', fermer);

        // Fermeture avec Entrée
        this.input.keyboard.once('keydown-ENTER', fermer);
    }
}